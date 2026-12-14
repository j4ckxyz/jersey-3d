"""Download the CC0 PBR texture sets used by the material library (Poly Haven and ambientCG).

Sources and candidates come from research/assets/manifest.json; the choice per slot is made in
materials.py. Files land in .cache/raw/textures/<source>/<id>/ and are never committed.
"""
from __future__ import annotations

import io
import json
import sys
import zipfile

from common import RAW, ROOT, download, log
from materials import MATERIALS

MANIFEST = ROOT / "research" / "assets" / "manifest.json"
RES = "2k"


def candidates():
    m = json.loads(MANIFEST.read_text())
    out = {}
    for slot, cands in m["textures"].items():
        for c in cands:
            out[(c["source"], c["id"])] = c
    return out


def fetch_polyhaven(c, dest):
    maps = c["maps"].get(RES) or c["maps"]["1k"]
    for kind in ("diffuse", "normal_gl", "arm", "roughness", "displacement"):
        url = maps.get(kind)
        if not url:
            continue
        if kind == "roughness" and maps.get("arm"):
            continue  # arm already packs AO / roughness / metal
        try:
            download(url, dest / f"{kind}.jpg", min_bytes=10000)
        except Exception as e:  # noqa: BLE001
            log("  failed", kind, e)


def fetch_ambientcg(c, dest):
    marker = dest / "color.jpg"
    if marker.exists():
        return
    maps = c["maps"].get(RES) or c["maps"]["1k"]
    url = maps["diffuse"]
    z = download(url, dest / "set.zip", min_bytes=100000)
    names = {"_Color.": "color.jpg", "_NormalGL.": "normal_gl.jpg", "_Roughness.": "roughness.jpg", "_Displacement.": "displacement.jpg", "_AmbientOcclusion.": "ao.jpg", "_Opacity.": "opacity.jpg"}
    with zipfile.ZipFile(z) as zf:
        for info in zf.infolist():
            for key, out in names.items():
                if key in info.filename and info.filename.lower().endswith((".jpg", ".png")):
                    data = zf.read(info)
                    (dest / (out if info.filename.lower().endswith(".jpg") else out.replace(".jpg", ".png"))).write_bytes(data)
    z.unlink()


def main():
    cands = candidates()
    only = set(sys.argv[1:])
    for name, spec in MATERIALS.items():
        if only and name not in only:
            continue
        key = (spec["source"], spec["id"])
        c = cands.get(key)
        dest = RAW / "textures" / spec["source"] / spec["id"]
        dest.mkdir(parents=True, exist_ok=True)
        if c is None:
            # not in the research manifest: construct the Poly Haven URLs directly
            if spec["source"] != "polyhaven":
                log("no manifest entry for", key)
                continue
            base = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{RES}/{spec['id']}/{spec['id']}"
            c = {"maps": {RES: {"diffuse": f"{base}_diff_{RES}.jpg", "normal_gl": f"{base}_nor_gl_{RES}.jpg", "arm": f"{base}_arm_{RES}.jpg", "displacement": f"{base}_disp_{RES}.jpg"}}}
        log(name, "<-", *key)
        try:
            (fetch_polyhaven if spec["source"] == "polyhaven" else fetch_ambientcg)(c, dest)
        except Exception as e:  # noqa: BLE001
            log("  FAILED", e)


if __name__ == "__main__":
    main()
