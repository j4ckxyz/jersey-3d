"""The shore between high and low water, from the tide itself (the "waterline method").

Each Sentinel-2 scene fetched by fetch_s2_tides.py shows which ground was under water at a
known tide height. Sorting the scenes by tide, a point of the shore is dry in all scenes below
some level and wet in all scenes above it: that level is its height. Thirty-odd scenes between
about -3.8 m and +3.9 m give the intertidal zone to a few decimetres - the real shape of the
beaches, gullies, sand banks and reefs - where the open bathymetry has nothing.

Used by build_terrain.py (heights) and build_surface.py (what the shore is made of and its
colour). Run directly for a preview:  python -I pipeline/build_intertidal.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import rasterio  # noqa: E402
from rasterio.warp import Resampling, reproject  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

from common import JTM, MHWS, RAW, WORK, log  # noqa: E402

SCENES = RAW / "s2" / "tide"
BAD_SCL = (0, 1, 3, 8, 9, 10)  # no data, saturated, cloud shadow, clouds, cirrus
MARGIN = 0.3  # m beyond the lowest / highest observed tide for ground that never changed state


def manifest() -> list[dict]:
    m = json.loads((SCENES / "manifest.json").read_text())
    return sorted(m, key=lambda c: c["tide"])


def warp_band(scene: str, band: str, shape, transform, resampling=Resampling.bilinear, dtype=np.float32):
    with rasterio.open(SCENES / scene / f"{band}.tif") as src:
        out = np.zeros(shape, dtype=dtype)
        reproject(rasterio.band(src, 1), out, dst_transform=transform, dst_crs=JTM, resampling=resampling, src_nodata=0, dst_nodata=0)
    return out


def is_wet(green: np.ndarray, nir: np.ndarray) -> np.ndarray:
    """Open water: dark in the near infra-red, or clearly greener than it."""
    ndwi = (green - nir) / np.maximum(green + nir, 1e-4)
    return (ndwi >= 0.12) | (nir <= 0.045)


def observe(shape, transform, tag: str):
    """(tides[K], codes[K, H, W]) with code 0 = no observation, 1 = dry, 2 = wet. Cached."""
    cache = WORK / f"tide_stack_{tag}.npz"
    scenes = manifest()
    ids = [c["id"] for c in scenes]
    if cache.exists():
        z = np.load(cache, allow_pickle=False)
        if list(z["ids"]) == ids and z["codes"].shape[1:] == tuple(shape):
            return z["tides"], z["codes"]
    codes = np.zeros((len(scenes),) + tuple(shape), np.uint8)
    for k, c in enumerate(scenes):
        g = warp_band(c["id"], "B03", shape, transform) * 1e-4
        n = warp_band(c["id"], "B08", shape, transform) * 1e-4
        scl = warp_band(c["id"], "SCL", shape, transform, Resampling.nearest, np.uint8)
        valid = (g > 0) & (n > 0) & ~np.isin(scl, BAD_SCL)
        # clouds have soft edges the mask misses
        valid = ndi.binary_erosion(valid, iterations=2, border_value=1)
        codes[k] = np.where(valid, np.where(is_wet(g, n), 2, 1), 0)
        log(f"  {c['id']} tide {c['tide']:+.2f} m: valid {valid.mean():.3f}")
    tides = np.array([c["tide"] for c in scenes], np.float32)
    WORK.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache, ids=np.array(ids), tides=tides, codes=codes)
    return tides, codes


def waterline(tides: np.ndarray, codes: np.ndarray):
    """Per pixel: height estimate, state (0 unknown, 1 bracketed, 2 never dry, 3 never wet), observation count."""
    K, H, W = codes.shape
    levels = np.empty(K + 1, np.float32)
    levels[0] = tides[0] - MARGIN
    levels[K] = tides[-1] + MARGIN
    levels[1:K] = (tides[:-1] + tides[1:]) * 0.5
    z = np.zeros((H, W), np.float32)
    state = np.zeros((H, W), np.uint8)
    count = np.zeros((H, W), np.uint8)
    step = 256
    for y0 in range(0, H, step):
        c = codes[:, y0 : y0 + step]
        wet = (c == 2).astype(np.int16)
        dry = (c == 1).astype(np.int16)
        # threshold j: scenes [0, j) should be dry, [j, K) wet
        wet_below = np.concatenate([np.zeros((1,) + c.shape[1:], np.int16), np.cumsum(wet, axis=0)], axis=0)
        dry_total = dry.sum(axis=0)
        dry_above = dry_total[None] - np.concatenate([np.zeros((1,) + c.shape[1:], np.int16), np.cumsum(dry, axis=0)], axis=0)
        err = wet_below + dry_above
        best = err.min(axis=0)
        is_best = err == best[None]
        j_lo = is_best.argmax(axis=0)
        j_hi = K - is_best[::-1].argmax(axis=0)
        zz = (levels[j_lo] + levels[j_hi]) * 0.5
        n = (c > 0).sum(axis=0)
        st = np.ones(n.shape, np.uint8)
        st[j_hi == 0] = 2
        st[j_lo == K] = 3
        # a point that changed state only once in a noisy record is not evidence
        st[n < 4] = 0
        z[y0 : y0 + step] = zz
        state[y0 : y0 + step] = st
        count[y0 : y0 + step] = n
    return z, state, count


def shore_heights(shape, transform, res: float, land: np.ndarray, emod: np.ndarray, tag: str) -> np.ndarray:
    """Height of everything outside the coastline on a JTM lattice (m, local datum)."""
    tides, codes = observe(shape, transform, tag)
    z, state, _ = waterline(tides, codes)
    del codes
    t_min = float(tides[0]) - MARGIN
    t_max = float(tides[-1]) + MARGIN
    sea = ~land
    d_land = ndi.distance_transform_edt(sea).astype(np.float32) * res

    # Specks of "ground" out at sea are white horses, boats and floating weed caught in a single
    # scene: away from the coast, keep only drying ground a few pixels across.
    dries = state != 2
    solid = ndi.binary_opening(dries, structure=np.ones((3, 3), bool))
    solid = ndi.binary_propagation(solid, mask=dries & ndi.binary_dilation(solid, iterations=2))
    speck = sea & dries & ~solid & (d_land > 40.0) & (state > 0)
    state = np.where(speck, 2, state)
    del dries, solid, speck

    # pixels touching the coast are part land: take their evidence from further out
    mixed = sea & (d_land < max(12.0, res * 0.8))
    trusted = sea & ~mixed & (state > 0)
    idx = ndi.distance_transform_edt(~trusted, return_distances=False, return_indices=True)
    fill = sea & ~trusted
    reach = np.hypot(idx[0] - np.arange(shape[0])[:, None], idx[1] - np.arange(shape[1])[None, :]) * res
    near_ok = fill & (reach < 60.0)
    state = np.where(near_ok, state[idx[0], idx[1]], np.where(fill, 0, state))
    z = np.where(near_ok, z[idx[0], idx[1]], z)
    del idx, reach

    out = np.empty(shape, np.float32)
    # no observation (outside the imagery): plain bathymetry, kept below the lowest seen tide near nothing
    unknown = sea & (state == 0)
    out[:] = np.minimum(emod, t_min)

    # never seen dry: slope away from the lowest waterline until the charted depth takes over
    wet = sea & ((state == 2) | unknown)
    d_edge = ndi.distance_transform_edt(wet).astype(np.float32) * res
    out[wet] = np.minimum(t_min, np.maximum(emod, t_min - 0.011 * d_edge))[wet]

    # between the waterlines
    mid = sea & (state == 1)
    out[mid] = z[mid]

    # never seen wet: the top of the beach, rising to the high-water line at the coast
    dry = sea & (state == 3)
    d_wet = ndi.distance_transform_edt(dry).astype(np.float32) * res
    top = MHWS - 0.05
    frac = d_wet / np.maximum(d_wet + d_land, 1e-3)
    rise = np.minimum(d_wet * 0.035, 1.4)  # isolated rocks far from land: a little above the highest seen tide
    out[dry] = np.minimum(top, np.maximum(t_max + (top - t_max) * frac, t_max + rise))[dry]

    # one continuous surface: smooth across the steps between tide levels (sea side only)
    sigma = max(1.0, 11.0 / res)
    w = ndi.gaussian_filter(sea.astype(np.float32), sigma)
    sm = ndi.gaussian_filter(np.where(sea, out, 0.0), sigma) / np.maximum(w, 1e-3)
    out = np.where(sea, sm, out)
    out = np.minimum(out, top)
    # carry the shore values in under the land, so that resampling near the coast only ever mixes sea-side heights
    idx = ndi.distance_transform_edt(land, return_distances=False, return_indices=True)
    return out[idx[0], idx[1]]


def exposed_colour(shape, transform, tag: str):
    """
    Mean reflectance (red, green, blue, near infra-red) of the shore over the lowest-tide scenes
    in which each point lay dry, and the number of such scenes (0 = never seen dry).
    """
    cache = WORK / f"shore_colour_{tag}.npz"
    scenes = [c for c in manifest() if (SCENES / c["id"] / "B04.tif").exists()]
    ids = [c["id"] for c in scenes]
    if cache.exists():
        z = np.load(cache, allow_pickle=False)
        if list(z["ids"]) == ids and z["rgbn"].shape[:2] == tuple(shape):
            return z["rgbn"], z["n"]
    acc = np.zeros(tuple(shape) + (4,), np.float32)
    cnt = np.zeros(shape, np.float32)
    for c in scenes:
        bands = [warp_band(c["id"], b, shape, transform, Resampling.cubic) * 1e-4 for b in ("B04", "B03", "B02", "B08")]
        scl = warp_band(c["id"], "SCL", shape, transform, Resampling.nearest, np.uint8)
        valid = (bands[1] > 0) & ~np.isin(scl, BAD_SCL)
        dry = valid & ~is_wet(bands[1], bands[3])
        # the pixels along the water's edge are part water
        dry = ndi.binary_erosion(dry, iterations=2)
        for i in range(4):
            acc[..., i] += np.where(dry, bands[i], 0.0)
        cnt += dry
        log(f"  colour {c['id']} tide {c['tide']:+.2f} m")
    rgbn = acc / np.maximum(cnt, 1.0)[..., None]
    np.savez_compressed(cache, ids=np.array(ids), rgbn=rgbn, n=cnt.astype(np.uint8))
    return rgbn, cnt.astype(np.uint8)


if __name__ == "__main__":
    from PIL import Image
    from rasterio.transform import from_origin

    from common import ISL_E0, ISL_H, ISL_N1, ISL_W

    shape = (ISL_H // 4 + 1, ISL_W // 4 + 1)
    tf = from_origin(ISL_E0 - 4.0, ISL_N1 + 4.0, 8.0, 8.0)
    tides, codes = observe(shape, tf, "isl8")
    z, state, count = waterline(tides, codes)
    log("scenes", len(tides), "tides", float(tides[0]), "..", float(tides[-1]))
    for s, name in ((1, "bracketed"), (2, "never dry"), (3, "never wet"), (0, "unknown")):
        log(f"  {name}: {(state == s).mean():.3f}")
    t = np.clip((z - tides[0]) / (tides[-1] - tides[0]), 0, 1)
    rgb = np.zeros(shape + (3,), np.float32)
    rgb[..., 0] = t
    rgb[..., 1] = 1 - np.abs(t - 0.5) * 2
    rgb[..., 2] = 1 - t
    rgb[state == 2] = (0.02, 0.05, 0.25)
    rgb[state == 3] = (0.85, 0.85, 0.8)
    rgb[state == 0] = (0.3, 0.0, 0.3)
    Image.fromarray((rgb * 255).astype(np.uint8)).save(WORK / "preview_waterline.png")
    log("preview", WORK / "preview_waterline.png")
