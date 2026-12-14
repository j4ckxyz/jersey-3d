"""Shared configuration and helpers for the Jersey data pipeline.

Everything is worked out in Jersey Transverse Mercator (EPSG:3109) metres on the local height
datum, so the model is true to scale. Raw downloads go to .cache/ (never committed); the
runtime tiles are written to public/data/ (deployed with the site, not kept on main).
"""
from __future__ import annotations

import gzip
import json
import struct
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
RAW = CACHE / "raw"
WORK = CACHE / "work"
OUT = ROOT / "public" / "data"

JTM = "EPSG:3109"
WGS84 = "EPSG:4326"

# Terrain quadtree root tile (JTM metres): a 32 768 m square, y index counted from the north.
ROOT_E0 = 26000.0
ROOT_N0 = 52000.0
ROOT_SIZE = 32768.0
TILE_PX = 256  # samples per tile edge (tiles carry 257 x 257 samples: edges are shared)

# The island working window, aligned to the 512 m tiles of level 6. Everything finer than the
# far field is produced inside it.
MAX_LEVEL = 6  # 2 m per sample
ISL_TX0, ISL_TX1 = 8, 56  # tile columns [8, 56)  (aligned to the 4096 m tiles of level 3)
ISL_TY0, ISL_TY1 = 8, 48  # tile rows   [8, 48) from the north
BASE_RES = ROOT_SIZE / (TILE_PX * 2**MAX_LEVEL)  # 2.0 m
ISL_E0 = ROOT_E0 + ISL_TX0 * 512.0
ISL_E1 = ROOT_E0 + ISL_TX1 * 512.0
ISL_N1 = ROOT_N0 + ROOT_SIZE - ISL_TY0 * 512.0  # north edge
ISL_N0 = ROOT_N0 + ROOT_SIZE - ISL_TY1 * 512.0  # south edge
ISL_W = int(round((ISL_E1 - ISL_E0) / BASE_RES))  # pixels (cell edges; +1 for shared sample)
ISL_H = int(round((ISL_N1 - ISL_N0) / BASE_RES))

# geographic bounding box comfortably containing the root tile
BBOX_LON = (-2.36, -1.84)
BBOX_LAT = (49.04, 49.38)

# Tidal levels, metres above the local (Jersey) datum - Ports of Jersey handbook via research/elevation
MSL = 0.15
MHWS = 5.12
MHWN = 2.22
MLWN = -1.88
MLWS = -4.48
LAT_LEVEL = -5.78
HAT = 6.32
CHART_DATUM = -5.88

UA = "jersey3d-pipeline/0.1 (open-data terrain build)"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def download(url: str, dest: Path, min_bytes: int = 1) -> Path:
    """Download to the cache unless it is already there."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size >= min_bytes:
        return dest
    log("download", url)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
    tmp.rename(dest)
    log("  ->", dest.relative_to(ROOT), f"{dest.stat().st_size / 1e6:.1f} MB")
    return dest


def island_transform():
    """Affine transform of the island window raster (pixel centres on the sample lattice)."""
    from rasterio.transform import from_origin

    # samples sit on tile-lattice points; a pixel-is-area raster whose pixel centres are those
    # points has its top-left corner half a cell out.
    return from_origin(ISL_E0 - BASE_RES / 2, ISL_N1 + BASE_RES / 2, BASE_RES, BASE_RES)


def island_shape():
    """(rows, cols) of the island raster including the shared last sample."""
    return ISL_H + 1, ISL_W + 1


def root_transform(res: float):
    from rasterio.transform import from_origin

    return from_origin(ROOT_E0 - res / 2, ROOT_N0 + ROOT_SIZE + res / 2, res, res)


def root_shape(res: float):
    n = int(round(ROOT_SIZE / res)) + 1
    return n, n


# ---------------------------------------------------------------------------------------------
# JRT raster tile container: tiny header + predicted, byte-plane-split, gzip-compressed samples.
# Decoded in the browser with DecompressionStream; far smaller than PNG for smooth data and
# free of canvas colour-management pitfalls.
#   magic 'JRT1' | u16 width | u16 height | u8 dtype (1=u8, 2=u16) | u8 channels | u8 predictor | u8 0
#   f32 scale | f32 offset     (value = stored * scale + offset)
#   payload (gzip of the whole file)
# predictor 0: raw; 1: horizontal+vertical plane prediction with zig-zag residuals (u16 only)
# ---------------------------------------------------------------------------------------------


def _zigzag16(v: np.ndarray) -> np.ndarray:
    v = v.astype(np.int32)
    return ((v << 1) ^ (v >> 31)).astype(np.uint16)


def encode_jrt(arr: np.ndarray, scale: float = 1.0, offset: float = 0.0, predictor: int = 0) -> bytes:
    if arr.ndim == 2:
        arr = arr[:, :, None]
    h, w, c = arr.shape
    if arr.dtype == np.uint8:
        dtype = 1
        body = np.ascontiguousarray(arr.transpose(2, 0, 1)).tobytes()  # channel planes
        predictor = 0
    elif arr.dtype == np.uint16:
        dtype = 2
        planes = []
        for ch in range(c):
            a = arr[:, :, ch].astype(np.int32)
            if predictor == 1:
                pred = np.zeros_like(a)
                pred[0, 1:] = a[0, :-1]
                pred[1:, 0] = a[:-1, 0]
                pred[1:, 1:] = a[1:, :-1] + a[:-1, 1:] - a[:-1, :-1]
                res = ((a - pred + 32768) & 0xFFFF) - 32768
                z = _zigzag16(res)
            else:
                z = a.astype(np.uint16)
            planes.append((z & 0xFF).astype(np.uint8).tobytes())
            planes.append((z >> 8).astype(np.uint8).tobytes())
        body = b"".join(planes)
    else:
        raise ValueError(arr.dtype)
    header = b"JRT1" + struct.pack("<HHBBBBff", w, h, dtype, c, predictor, 0, scale, offset)
    return gzip.compress(header + body, compresslevel=9, mtime=0)


# heights are stored as u16: metres = v * H_SCALE + H_OFFSET
H_SCALE = 0.005
H_OFFSET = -100.0


def quantize_height(h: np.ndarray) -> np.ndarray:
    return np.clip(np.rint((h - H_OFFSET) / H_SCALE), 0, 65535).astype(np.uint16)


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":")))


if __name__ == "__main__":
    print("island window E", ISL_E0, ISL_E1, "N", ISL_N0, ISL_N1, "px", ISL_W, ISL_H, "res", BASE_RES)
