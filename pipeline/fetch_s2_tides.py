"""Step 1b: Sentinel-2 scenes of Jersey at many states of the tide.

Jersey's tide ranges over 12 m and the open bathymetry (EMODnet) knows nothing reliable about
the ground between high and low water. Every cloud-free satellite pass, though, shows where the
water's edge was at a known moment, i.e. one height contour of the shore (the "waterline
method"). This script searches the public Sentinel-2 L2A archive (Earth Search STAC), works out
the tide at St Helier for every pass with the harmonic model in tide.py, and downloads Jersey's
window of the clearest scenes spread over the tide levels the satellite ever sees (its ~11:15
UTC passes fall between about -3 m and +4 m on the local datum).

Usage:  python -I pipeline/fetch_s2_tides.py [--list]
"""
from __future__ import annotations

import datetime as dt
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import rasterio  # noqa: E402

from common import RAW, UA, log, write_json  # noqa: E402
from fetch import window_cog  # noqa: E402
from tide import tide_height  # noqa: E402

STAC = "https://earth-search.aws.element84.com/v1/search"
DEST = RAW / "s2" / "tide"
# the island, its reefs and Les Ecrehous
BOUNDS = (-2.30, 49.13, -1.90, 49.33)
ASSETS = {"green": "B03", "nir": "B08", "swir16": "B11", "scl": "SCL", "blue": "B02", "red": "B04"}
BIN = 0.4  # m of tide height
PER_BIN = 2
COLOUR_BELOW = -2.4  # m
MONTHS = range(3, 11)  # high sun: short shadows (shadow reads as water)


def search(start: str, end: str):
    body = {
        "collections": ["sentinel-2-l2a"],
        "bbox": [-2.25, 49.16, -2.01, 49.26],
        "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z",
        "query": {"eo:cloud_cover": {"lt": 35}},
        "limit": 100,
    }
    items = []
    url = STAC
    while True:
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "User-Agent": UA})
        with urllib.request.urlopen(req, timeout=120) as r:
            page = json.loads(r.read())
        items += page.get("features", [])
        nxt = next((l for l in page.get("links", []) if l.get("rel") == "next"), None)
        if not nxt:
            break
        url = nxt["href"]
        body = nxt.get("body", body)
    return items


def clear_fraction(scl_path: Path) -> tuple[float, float]:
    """(share of the window that is cloud, cloud shadow or cirrus; share with no data)"""
    with rasterio.open(scl_path) as src:
        a = src.read(1)
    return float(np.isin(a, (3, 8, 9, 10)).mean()), float((a == 0).mean())


def main():
    items = search("2024-03-01", "2026-12-01")
    cands = []
    for it in items:
        p = it["properties"]
        if "30UWV" not in str(p.get("grid:code", it["id"])):
            continue
        t = dt.datetime.fromisoformat(p["datetime"].replace("Z", "+00:00"))
        if t.month not in MONTHS:
            continue
        if not all(k in it["assets"] for k in ASSETS):
            continue
        cands.append(
            {
                "id": it["id"],
                "datetime": p["datetime"],
                "tide": round(tide_height(t), 3),
                "cloud": p.get("eo:cloud_cover", 100.0),
                "offset_applied": bool(p.get("earthsearch:boa_offset_applied", False)),
                "baseline": str(p.get("s2:processing_baseline", "")),
                "assets": {v: it["assets"][k]["href"] for k, v in ASSETS.items()},
            }
        )
    log(f"{len(items)} items, {len(cands)} candidates; tide range {min(c['tide'] for c in cands):.2f} .. {max(c['tide'] for c in cands):.2f} m")
    if "--list" in sys.argv:
        for c in sorted(cands, key=lambda c: c["tide"]):
            print(f"{c['tide']:6.2f} m  cloud {c['cloud']:5.1f}%  {c['datetime']}  {c['id']}  offset {c['offset_applied']} baseline {c['baseline']}")
        return

    # 1. how clear was it over Jersey itself? (the scene classification band is small)
    def check(c):
        d = DEST / c["id"]
        try:
            window_cog(c["assets"]["SCL"], d / "SCL.tif", BOUNDS)
            c["local_cloud"], c["local_nodata"] = (round(v, 4) for v in clear_fraction(d / "SCL.tif"))
        except Exception as e:  # noqa: BLE001
            log("  skip", c["id"], e)
            c["local_cloud"], c["local_nodata"] = 1.0, 1.0
        return c

    with ThreadPoolExecutor(8) as pool:
        cands = list(pool.map(check, cands))

    # 2. the clearest scenes of every tide-height bin
    bins: dict[int, list] = {}
    for c in cands:
        if c["local_cloud"] <= 0.02 and c["local_nodata"] <= 0.01:
            bins.setdefault(int(np.floor(c["tide"] / BIN)), []).append(c)
    chosen = []
    for b in sorted(bins):
        chosen += sorted(bins[b], key=lambda c: c["local_cloud"])[:PER_BIN]
    keep = {c["id"] for c in chosen}
    for c in cands:
        if c["id"] not in keep:
            d = DEST / c["id"]
            (d / "SCL.tif").unlink(missing_ok=True)
            if d.exists() and not any(d.iterdir()):
                d.rmdir()

    # 3. their bands; colour (blue, red) only from the lowest tides, which show the most ground
    jobs = []
    for c in chosen:
        for band in ("B03", "B08", "B11") + (("B02", "B04") if c["tide"] < COLOUR_BELOW else ()):
            jobs.append((c["assets"][band], DEST / c["id"] / f"{band}.tif"))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda j: window_cog(j[0], j[1], BOUNDS), jobs))
    chosen.sort(key=lambda c: c["tide"])
    for c in chosen:
        log(f"  {c['id']}: tide {c['tide']:+.2f} m, local cloud {c['local_cloud']:.3f}")
    write_json(DEST / "manifest.json", [{k: v for k, v in c.items() if k != "assets"} for c in chosen])
    log(f"{len(chosen)} scenes, tide {chosen[0]['tide']:.2f} .. {chosen[-1]['tide']:.2f} m")


if __name__ == "__main__":
    main()
