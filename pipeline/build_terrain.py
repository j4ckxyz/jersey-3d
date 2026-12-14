"""Step 3: the height model.

Land comes from GEDTM30 (30 m bare-earth, CC BY 4.0), the sea bed from EMODnet (CC BY 4.0,
shifted from lowest astronomical tide to the local datum), the shore that dries between the
tides from Sentinel-2 waterlines (build_intertidal.py), and the line between land and shore
from the OpenStreetMap coastline (mean high water springs). The result is a
2 m grid over the island and a 16 m grid over the whole 32.8 km root tile, cut into a quadtree
of 257 x 257 sample tiles (stored with a one-sample apron, 259 x 259).
"""
from __future__ import annotations

import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # run with python -I: the script folder is not on the path

import numpy as np
import rasterio
from rasterio import features
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi
from shapely.geometry import LineString
from shapely.ops import polygonize, unary_union

from common import (
    BASE_RES, H_OFFSET, H_SCALE, HAT, ISL_E0, ISL_N1, ISL_TX0, ISL_TX1, ISL_TY0, ISL_TY1, JTM, LAT_LEVEL, MAX_LEVEL, MHWS, OUT, RAW, ROOT_E0,
    ROOT_N0, ROOT_SIZE, TILE_PX, WORK, encode_jrt, island_shape, island_transform, log, quantize_height, root_shape,
    root_transform, write_json,
)

FAR_RES = 16.0  # level 3 lattice
EMODNET_TO_LOCAL = LAT_LEVEL  # EMODnet sea cells are relative to LAT, 5.78 m below the local datum


def load_land_polygons():
    with open(WORK / "osm" / "lines.pkl", "rb") as f:
        lines = pickle.load(f)
    coast = [LineString(l["xy"]) for l in lines if l["tags"].get("natural") == "coastline" and len(l["xy"]) >= 2]
    merged = unary_union(coast)
    polys = [p for p in polygonize(merged) if p.area > 4.0]
    log(f"coastline ways {len(coast)} -> {len(polys)} land polygons, largest {max(p.area for p in polys) / 1e6:.2f} km2")
    return polys


def warp(src_path, shape, transform, resampling, fill_nodata_nearest=False, src_nodata=None):
    with rasterio.open(src_path) as src:
        a = src.read(1).astype(np.float32)
        nod = src.nodata if src_nodata is None else src_nodata
        if nod is not None:
            bad = (a == nod) | ~np.isfinite(a) | (a > 1e30)
        else:
            bad = ~np.isfinite(a)
        valid = ~bad
        if fill_nodata_nearest and bad.any():
            idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
            a = a[tuple(idx)]
        out = np.empty(shape, dtype=np.float32)
        reproject(a, out, src_transform=src.transform, src_crs=src.crs, dst_transform=transform, dst_crs=JTM, resampling=resampling)
        vout = np.empty(shape, dtype=np.float32)
        reproject(valid.astype(np.float32), vout, src_transform=src.transform, src_crs=src.crs, dst_transform=transform, dst_crs=JTM, resampling=Resampling.bilinear)
    return out, vout


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def compose(shape, transform, res, polys, tag):
    """Height field on the given JTM lattice."""
    land = features.rasterize(((p, 1) for p in polys), out_shape=shape, transform=transform, fill=0, dtype=np.uint8, all_touched=False).astype(bool)
    log("  land fraction", round(float(land.mean()), 4))
    dtm, dtm_valid = warp(RAW / "dem" / "gedtm30.tif", shape, transform, Resampling.cubic_spline, fill_nodata_nearest=True)

    if (RAW / "s2" / "tide" / "manifest.json").exists():
        from build_intertidal import shore_heights

        if res < 8.0:
            # the satellite sees 10 m: work the shore out on an 8 m lattice and enlarge it
            from rasterio.transform import from_origin

            f = int(round(8.0 / res))
            cshape = ((shape[0] - 1) // f + 1, (shape[1] - 1) // f + 1)
            ctf = from_origin(ISL_E0 - 4.0, ISL_N1 + 4.0, 8.0, 8.0)
            cland = features.rasterize(((p, 1) for p in polys), out_shape=cshape, transform=ctf, fill=0, dtype=np.uint8).astype(bool)
            cemod, _ = warp(RAW / "dem" / "emodnet.tif", cshape, ctf, Resampling.cubic_spline)
            coarse = shore_heights(cshape, ctf, 8.0, cland, cemod + EMODNET_TO_LOCAL, tag)
            sea = ndi.zoom(coarse, (shape[0] / cshape[0], shape[1] / cshape[1]), order=3, mode="nearest", grid_mode=False).astype(np.float32)
            assert sea.shape == tuple(shape), (sea.shape, shape)
            del coarse, cemod, cland
        else:
            emod, _ = warp(RAW / "dem" / "emodnet.tif", shape, transform, Resampling.cubic_spline)
            sea = shore_heights(shape, transform, res, land, emod + EMODNET_TO_LOCAL, tag)
            del emod
        np.minimum(sea, MHWS - 0.05, out=sea)
    else:
        sea, _ = warp(RAW / "dem" / "emodnet.tif", shape, transform, Resampling.cubic_spline)
        sea += EMODNET_TO_LOCAL
        # No waterline data: everything outside the coastline is by definition below mean high
        # water springs. EMODnet cells that straddle the shore carry land heights, so cap them
        # with a gentle beach profile falling away from the high-water line.
        d_out = ndi.distance_transform_edt(~land).astype(np.float32) * res
        cap = (MHWS - 0.35) - np.minimum(d_out, 400.0) * 0.012 - np.clip(d_out - 400.0, 0, None) * 0.002
        sea = np.minimum(sea, cap, out=sea)
        del cap, d_out

    # Land side: never below the tide. Behind a beach the ground starts just above the
    # high-water line and gains height inland; where the sea stands against a wall, quay or
    # cliff foot it is clear of the highest tide from the edge on.
    d_in, idx = ndi.distance_transform_edt(land, return_indices=True)
    d_in = d_in.astype(np.float32) * res
    foot = sea[idx[0], idx[1]]
    del idx
    top = HAT + 0.6
    start = top - 1.6 * smoothstep(3.0, 4.6, foot)
    floor = start + (top - start) * smoothstep(0.0, 30.0, d_in)
    np.maximum(dtm, floor, out=dtm)
    del d_in, foot, start, floor
    h = np.where(land, dtm, sea).astype(np.float32)
    del dtm, sea
    return h, land


APRON = 1  # extra samples around every tile so the client can take seam-free central differences


def cut(a, py, px, stride):
    """Tile samples (TILE_PX + 1 + 2 * APRON squared) at the given stride, edge-replicated at the raster border."""
    k = np.arange(-APRON, TILE_PX + 1 + APRON) * stride
    ys = np.clip(py + k, 0, a.shape[0] - 1)
    xs = np.clip(px + k, 0, a.shape[1] - 1)
    return a[np.ix_(ys, xs)]


def write_tile(level, tx, ty, block):
    path = OUT / "terrain" / "h" / str(level) / f"{tx}_{ty}.jrt"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(encode_jrt(quantize_height(block), H_SCALE, H_OFFSET, predictor=1))
    return path.stat().st_size


def main():
    if "--tiles" in sys.argv:
        # re-cut the tiles from the rasters of an earlier run
        h = np.load(WORK / "height_2m.npy")
        land = np.load(WORK / "land_2m.npy")
        far = np.load(WORK / "height_far16.npy")
    else:
        polys = load_land_polygons()
        log("far field 16 m")
        fshape = root_shape(FAR_RES)
        far, far_land = compose(fshape, root_transform(FAR_RES), FAR_RES, polys, "far16")
        log("island 2 m", island_shape())
        h, land = compose(island_shape(), island_transform(), BASE_RES, polys, "isl8")
        WORK.mkdir(parents=True, exist_ok=True)
        np.save(WORK / "height_2m.npy", h)
        np.save(WORK / "land_2m.npy", land)
        np.save(WORK / "height_far16.npy", far)
    log("height range", float(h.min()), float(h.max()))

    # Level pyramid. Each coarser level is the finer one low-pass filtered (3 x 3 tent) and then
    # decimated, so distant terrain is a smooth, alias-free version of the near terrain and
    # coastlines keep their sub-cell position. (The client morphs every vertex onto the parent
    # level's own sample, so levels still meet exactly.)
    def reduce(a):
        p = np.pad(a, 1, mode="edge")
        # separable [1 2 1] / 4, evaluated only at the even samples
        v = (p[:-2, :] + 2 * p[1:-1, :] + p[2:, :]) * 0.25
        v = v[::2, :]
        o = (v[:, :-2] + 2 * v[:, 1:-1] + v[:, 2:]) * 0.25
        return np.ascontiguousarray(o[:, ::2])

    import shutil

    shutil.rmtree(OUT / "terrain" / "h", ignore_errors=True)  # generated: drop tiles of earlier runs
    total = 0
    index = {}
    lvl = h
    for level in range(MAX_LEVEL, 3, -1):
        stride = 2 ** (MAX_LEVEL - level)
        tiles = []
        x0 = ISL_TX0 // stride
        x1 = ISL_TX1 // stride
        y0 = ISL_TY0 // stride
        y1 = ISL_TY1 // stride
        for ty in range(y0, y1):
            for tx in range(x0, x1):
                px = (tx - x0) * TILE_PX
                py = (ty - y0) * TILE_PX
                block = cut(lvl, py, px, 1)
                if block[1:-1, 1:-1].max() < -14.0:
                    continue  # open sea: the coarse levels are enough
                total += write_tile(level, tx, ty, block)
                tiles.append([tx, ty])
        index[str(level)] = tiles
        log(f"level {level}: {len(tiles)} tiles")
        lvl = reduce(lvl)
    # lvl is now the island at 16 m: paste it into the far-field lattice (level 3)
    fx0 = int(ISL_TX0 * 512 / FAR_RES)
    fy0 = int(ISL_TY0 * 512 / FAR_RES)
    far[fy0 : fy0 + lvl.shape[0], fx0 : fx0 + lvl.shape[1]] = lvl
    lvl = far
    for level in range(3, -1, -1):
        n = 2**level
        tiles = []
        for ty in range(n):
            for tx in range(n):
                block = cut(lvl, ty * TILE_PX, tx * TILE_PX, 1)
                total += write_tile(level, tx, ty, block)
                tiles.append([tx, ty])
        index[str(level)] = tiles
        log(f"level {level}: {len(tiles)} tiles")
        if level > 0:
            lvl = reduce(lvl)

    # whole-root overview (32 m) used for water depth, far shading and the minimap
    ov = reduce(far)
    (OUT / "terrain").mkdir(parents=True, exist_ok=True)
    (OUT / "terrain" / "overview.jrt").write_bytes(encode_jrt(quantize_height(ov), H_SCALE, H_OFFSET, predictor=1))
    write_json(
        OUT / "terrain" / "meta.json",
        {
            "root": {"e0": ROOT_E0, "n0": ROOT_N0, "size": ROOT_SIZE},
            "tilePx": TILE_PX,
            "apron": APRON,
            "maxLevel": MAX_LEVEL,
            "height": {"scale": H_SCALE, "offset": H_OFFSET},
            "overview": {"px": int(ov.shape[0])},
            "tiles": index,
            "tides": {"msl": 0.15, "mhws": 5.12, "mhwn": 2.22, "mlwn": -1.88, "mlws": -4.48, "lat": -5.78, "hat": 6.32},
        },
    )
    log(f"terrain tiles total {total / 1e6:.1f} MB")

    if "--preview" in sys.argv:
        from PIL import Image

        s = h[::8, ::8]
        gy, gx = np.gradient(s, 16.0)
        shade = np.clip(0.55 + 0.9 * (-gx * 0.6 + gy * 0.6), 0, 1)
        rgb = np.zeros(s.shape + (3,), np.float32)
        landm = land[::8, ::8]
        t = np.clip(s / 130.0, 0, 1)[..., None]
        rgb[:] = np.where(landm[..., None], (1 - t) * np.array([0.35, 0.55, 0.3]) + t * np.array([0.75, 0.7, 0.55]), 0)
        d = np.clip(-s / 30.0, 0, 1)[..., None]
        seac = (1 - d) * np.array([0.75, 0.72, 0.55]) + d * np.array([0.05, 0.2, 0.4])
        tidal = (~landm) & (s > -4.5)
        seac = np.where(tidal[..., None], seac, (1 - d) * np.array([0.25, 0.5, 0.6]) + d * np.array([0.05, 0.2, 0.4]))
        rgb = np.where(landm[..., None], rgb, seac) * shade[..., None]
        Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(WORK / "preview_height.png")
        log("preview", WORK / "preview_height.png")


if __name__ == "__main__":
    main()
