"""Step 2b: trees - where they stand, how tall they are and roughly what kind.

Source: Meta / WRI High Resolution Canopy Height v2 (CC BY 4.0), a ~0.8 m map of vegetation
height. It is resampled to the 2 m island lattice (keeping the tallest value in each cell), cut
to the land and cleared of buildings; canopy of at least 3 m is then filled with trees and
shrubs at the spacing real stands have, each with a height and a crown radius. The kind of tree
is not in any open data set, so it is inferred from Sentinel-2: conifers are dark in the near
infrared, evergreen oaks stay green in March, low growth is hedgerow shrub, the rest is
deciduous broadleaf.

Outputs
  .cache/work/canopy_2m.npy            canopy height raster (u8, 0.25 m units)
  public/data/trees/<tx>_<ty>.bin      instances per 512 m tile, tallest first (gzip):
                                       'JTR2' | u32 count | u16 x[] | u16 z[] | u16 ground[] | u8 height[] | u8 radius[] | u8 kind[] | u8 seed[]
                                       (x, z: 0..65535 across the tile; ground: terrain height code, see common.H_SCALE)
  public/data/trees/meta.json

Usage:  python -I pipeline/build_canopy.py [--preview]
"""
from __future__ import annotations

import gzip
import json
import pickle
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import rasterio  # noqa: E402
from rasterio import features  # noqa: E402
from rasterio.transform import from_origin  # noqa: E402
from rasterio.warp import Resampling, reproject  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

from common import (  # noqa: E402
    BASE_RES, H_OFFSET, H_SCALE, ISL_E0, ISL_H, ISL_N1, ISL_TX0, ISL_TY0, ISL_W, JTM, OUT, RAW, TILE_PX, WORK, island_shape, island_transform, log,
    quantize_height, write_json,
)

SPECIES = ["broadleaf", "shrub", "holm_oak", "pine", "cypress"]
MIN_HEIGHT = 3.0
H_UNIT = 0.2  # m per stored height unit
R_UNIT = 0.1
WINTER_SCENE = "S2A_30UWV_20260318_0_L2A"


def canopy_raster(shape, tf) -> np.ndarray:
    """Tallest canopy height (m) in every 2 m cell."""
    out = np.zeros(shape, np.uint8)
    for path in sorted((RAW / "chm").glob("*.tif")):
        log("  warp", path.name)
        part = np.zeros(shape, np.uint8)
        with rasterio.open(path) as src:
            reproject(rasterio.band(src, 1), part, dst_transform=tf, dst_crs=JTM, resampling=Resampling.max, src_nodata=None, dst_nodata=0)
        np.maximum(out, part, out=out)
    return out


def band(scene_dir: Path, b: str, shape, tf) -> np.ndarray:
    """Surface reflectance of one Sentinel-2 band on a JTM lattice."""
    with rasterio.open(scene_dir / f"{b}.tif") as src:
        o = np.zeros(shape, np.float32)
        reproject(rasterio.band(src, 1), o, dst_transform=tf, dst_crs=JTM, resampling=Resampling.bilinear)
    return o * 1e-4


def ndvi(scene_dir: Path, shape, tf) -> np.ndarray:
    r, n = band(scene_dir, "B04", shape, tf), band(scene_dir, "B08", shape, tf)
    return (n - r) / np.maximum(n + r, 1e-4)


def hash01(a: np.ndarray, b: np.ndarray, k: int) -> np.ndarray:
    h = (a.astype(np.uint64) * 73856093) ^ (b.astype(np.uint64) * 19349663) ^ np.uint64(k * 83492791)
    h = (h ^ (h >> np.uint64(13))) * np.uint64(1274126177)
    h = h ^ (h >> np.uint64(16))
    return (h & np.uint64(0xFFFFFF)).astype(np.float64) / float(0x1000000)


def main():
    shape = island_shape()
    tf = island_transform()
    with open(WORK / "osm" / "areas.pkl", "rb") as f:
        areas = pickle.load(f)
    from build_terrain import load_land_polygons

    land = features.rasterize(((p, 1) for p in load_land_polygons()), out_shape=shape, transform=tf, fill=0, dtype=np.uint8).astype(bool)
    footprints = [a["geom"] for a in areas if "building" in a["tags"]]
    if (WORK / "town.pkl").exists():
        # the buildings as planned (build_town.py): the mapped ones and the inferred houses
        import town  # noqa: F401

        footprints = [b.poly.buffer(0.8) for b in pickle.load(open(WORK / "town.pkl", "rb"))["buildings"]]
    builds = features.rasterize(((g, 1) for g in footprints), out_shape=shape, transform=tf, fill=0, dtype=np.uint8, all_touched=True).astype(bool)
    builds = ndi.binary_dilation(builds, iterations=1)

    log("canopy height")
    chm = canopy_raster(shape, tf).astype(np.float32)
    chm[~land | builds] = 0
    # the model reads a couple of metres of noise over bare ground and water
    chm[chm < 2.0] = 0
    np.save(WORK / "canopy_2m.npy", np.clip(np.rint(chm * 4), 0, 255).astype(np.uint8))
    log(f"  land with canopy over 2 m: {(chm[land] >= 2).mean():.3f}, over 5 m: {(chm[land] >= 5).mean():.3f}, max {chm.max():.0f} m")

    # --- where trees stand -------------------------------------------------------------------------
    # The canopy map is smoother than single crowns (a wood reads as one surface), so trees are
    # dealt out over it at the spacing real stands have: every cell whose random priority is the
    # highest in its neighbourhood becomes a tree (an even, unpatterned spread: one stem per
    # ~36 m2 of low growth, one per ~100 m2 of tall trees). Where the map does show a distinct
    # crown, its top gets the highest priority, so lone trees stand where they really are.
    log("tree positions")
    sm = ndi.gaussian_filter(chm, 0.7)
    yy, xx = np.mgrid[0 : shape[0], 0 : shape[1]]
    prio = hash01(xx, yy, 1).astype(np.float32) + 0.01
    del yy, xx
    prio[(sm >= ndi.maximum_filter(sm, size=5)) & (sm >= MIN_HEIGHT)] += 2.0
    classes = np.load(WORK / "class_2m.npy", mmap_mode="r")
    names = json.loads((OUT / "surface" / "meta.json").read_text())["classes"]
    bare = np.isin(classes, [names.index(n) for n in ("paved", "concrete", "building", "water", "sand_dry", "sand_wet", "shingle", "mud", "seabed_sand", "seabed_rock")])
    prio[bare | (sm < MIN_HEIGHT)] = 0
    peak = (prio > 0) & np.where(sm < 9.0, prio >= ndi.maximum_filter(prio, size=3), prio >= ndi.maximum_filter(prio, size=5))
    del prio, bare
    py, px = np.nonzero(peak)
    # a tree in a stand reaches the canopy top around it
    h = ndi.maximum_filter(chm, size=3)[py, px] * (0.88 + 0.12 * hash01(px, py, 5))
    h = np.maximum(h, MIN_HEIGHT)
    log(f"  {len(py)} trees and shrubs")

    # --- crown radius: allometry, held in check by the neighbours --------------------------------
    r = 1.0 + 0.28 * h
    from scipy.spatial import cKDTree

    pts = np.column_stack([px * BASE_RES, py * BASE_RES])
    d, _ = cKDTree(pts).query(pts, k=3)
    # crowns in a row or a stand interlock; they do not stop half way to the neighbour
    r = np.minimum(r, np.maximum(d[:, 1:].mean(axis=1) * 1.1, 1.4))

    # --- kind ------------------------------------------------------------------------------------
    # Not in any open data set, so inferred from two Sentinel-2 scenes where the canopy is closed
    # (elsewhere the pixel is mostly grass): conifers are dark in the near infrared in summer,
    # evergreen oaks are the greenest thing in a March scene; the rest is deciduous broadleaf.
    log("kinds")
    lshape = (ISL_H // 4 + 1, ISL_W // 4 + 1)
    ltf = from_origin(ISL_E0 - 4.0, ISL_N1 + 4.0, 8.0, 8.0)
    cover = ndi.uniform_filter((chm >= 5.0).astype(np.float32), size=5)[::4, ::4]
    closed = ndi.binary_erosion(cover >= 0.9)
    sdir = RAW / "s2" / "summer"
    summer_nir = band(sdir, "B08", lshape, ltf)
    wdir = RAW / "s2" / "tide" / WINTER_SCENE
    if (wdir / "B04.tif").exists():
        winter = ndvi(wdir, lshape, ltf)
    else:
        log("  no winter scene: evergreen oaks not inferred")
        winter = np.zeros(lshape, np.float32)
    conifer8 = closed & ((summer_nir < 0.30) | ((winter >= 0.82) & (summer_nir < 0.36)))
    ever8 = closed & (winter >= 0.80) & ~conifer8
    cy = np.minimum((py + 2) // 4, lshape[0] - 1)
    cx = np.minimum((px + 2) // 4, lshape[1] - 1)
    conifer = conifer8[cy, cx]
    ever = ever8[cy, cx]
    open_grown = ~closed[cy, cx]
    sea_dist = ndi.distance_transform_edt(land)[py, px] * BASE_RES
    coastal = sea_dist < 600.0
    u = hash01(px, py, 7)
    tall = h >= 6.5
    kind = np.zeros(len(py), np.uint8)
    kind[~tall] = 1
    kind[tall & ever] = 2
    kind[tall & conifer & (u < 0.75)] = 3
    kind[tall & conifer & (u >= 0.75)] = 4
    # hedgerow, garden and roadside trees: a share of evergreens, more of them pines and cypresses by the sea
    kind[tall & open_grown & (u < 0.07)] = 2
    kind[tall & open_grown & coastal & (u >= 0.07) & (u < 0.17)] = 3
    kind[tall & open_grown & coastal & (u >= 0.17) & (u < 0.22)] = 4
    kind[tall & open_grown & ~coastal & (u >= 0.07) & (u < 0.10)] = 3
    for i, name in enumerate(SPECIES):
        log(f"  {name}: {(kind == i).sum()}")

    # --- tiles -----------------------------------------------------------------------------------
    out = OUT / "trees"
    if out.exists():
        for f in out.glob("*.bin"):
            f.unlink()
    out.mkdir(parents=True, exist_ok=True)
    tx = px // TILE_PX
    ty = py // TILE_PX
    key = ty.astype(np.int64) * 4096 + tx
    order = np.lexsort((-h, key))
    key_s = key[order]
    starts = np.flatnonzero(np.r_[True, key_s[1:] != key_s[:-1]])
    ends = np.r_[starts[1:], len(order)]
    seed = (hash01(px, py, 3) * 256).astype(np.uint8)
    # sub-cell jitter so trees do not sit on a visible 2 m lattice
    jx = (hash01(px, py, 11) - 0.5) * BASE_RES * 0.9
    jy = (hash01(px, py, 13) - 0.5) * BASE_RES * 0.9
    ground = quantize_height(np.load(WORK / "height_2m.npy", mmap_mode="r")[py, px].astype(np.float32))
    index = []
    total = 0
    for s, e in zip(starts, ends):
        idx = order[s:e]
        ttx, tty = int(tx[idx[0]]), int(ty[idx[0]])
        lx = (px[idx] - ttx * TILE_PX) * BASE_RES + jx[idx]
        lz = (py[idx] - tty * TILE_PX) * BASE_RES + jy[idx]
        size = TILE_PX * BASE_RES
        qx = np.clip(np.rint(lx / size * 65535), 0, 65535).astype("<u2")
        qz = np.clip(np.rint(lz / size * 65535), 0, 65535).astype("<u2")
        qh = np.clip(np.rint(h[idx] / H_UNIT), 1, 255).astype(np.uint8)
        qr = np.clip(np.rint(r[idx] / R_UNIT), 1, 255).astype(np.uint8)
        body = (b"JTR2" + struct.pack("<I", len(idx)) + qx.tobytes() + qz.tobytes() + ground[idx].astype("<u2").tobytes() + qh.tobytes() + qr.tobytes()
                + kind[idx].tobytes() + seed[idx].tobytes())
        name = f"{ISL_TX0 + ttx}_{ISL_TY0 + tty}.bin"
        (out / name).write_bytes(gzip.compress(body, compresslevel=9, mtime=0))
        total += (out / name).stat().st_size
        index.append([ISL_TX0 + ttx, ISL_TY0 + tty, int(len(idx))])
    write_json(
        out / "meta.json",
        {"level": 6, "species": SPECIES, "heightUnit": H_UNIT, "radiusUnit": R_UNIT, "ground": {"scale": H_SCALE, "offset": H_OFFSET}, "count": int(len(py)), "tiles": index,
         "credit": "Tree heights: Meta and World Resources Institute, High Resolution Canopy Height Maps v2 (CC BY 4.0)"},
    )
    log(f"{len(index)} tree tiles, {total / 1e6:.2f} MB")

    if "--preview" in sys.argv:
        from PIL import Image

        img = np.zeros(shape + (3,), np.uint8)
        img[land] = (60, 70, 50)
        t = np.clip(chm / 25.0, 0, 1)
        img[..., 1] = np.maximum(img[..., 1], (t * 255).astype(np.uint8))
        col = np.array([(255, 255, 120), (255, 150, 60), (120, 200, 255), (255, 80, 200), (200, 120, 255)], np.uint8)
        img[py, px] = col[kind]
        y0, x0 = 4600, 5200
        Image.fromarray(img[y0 : y0 + 1100, x0 : x0 + 1600]).save(WORK / "preview_trees.png")
        Image.fromarray(img[::6, ::6]).save(WORK / "preview_canopy.png")


if __name__ == "__main__":
    main()
