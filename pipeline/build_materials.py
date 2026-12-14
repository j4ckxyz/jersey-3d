"""Step 5: pack the material library for the browser.

Each material in materials.py becomes two small images per resolution:
  <name>_<size>_a.webp   albedo (sRGB), with half of the scan's ambient occlusion baked in
  <name>_<size>_n.jpg    at half the size - R, G: tangent-space normal x, y (OpenGL convention);
                         B: height. Shading detail needs less resolution than colour, and noisy
                         normals are what costs download size.
plus one manifest (materials.json) with the real-world repeat size, mean colour and roughness
of each. The repeat is snapped to a power of two metres so that texture coordinates can be
taken relative to the camera without the pattern jumping (see terrain/Surface.ts).

Usage:  python -I pipeline/build_materials.py [--group ground,wall] [--sheet]
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from PIL import Image, ImageFile  # noqa: E402

from common import RAW, ROOT, WORK, log, write_json  # noqa: E402
from materials import MATERIALS  # noqa: E402

OUT = ROOT / "public" / "assets" / "gen" / "materials"
SIZES = (1024, 512)
AO_BAKE = 0.5

Image.MAX_IMAGE_PIXELS = None
ImageFile.MAXBLOCK = 1 << 24  # optimised 4:4:4 JPEGs overflow Pillow's default output buffer


def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))


def linear_to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0.0), 1 / 2.4) - 0.055)


def load(path: Path, mode: str) -> np.ndarray:
    return np.asarray(Image.open(path).convert(mode), dtype=np.float32) / 255.0


def resize(a: np.ndarray, size: int) -> np.ndarray:
    """Area-average down to size x size (channels kept), exact for the usual 2x / 4x steps."""
    h, w = a.shape[:2]
    if h == w and h % size == 0:
        f = h // size
        if f == 1:
            return a
        return a.reshape(size, f, size, f, -1).mean(axis=(1, 3)).reshape((size, size) + a.shape[2:])
    planes = a.reshape(h, w, -1)
    out = [np.asarray(Image.fromarray(planes[..., i], mode="F").resize((size, size), Image.Resampling.BOX)) for i in range(planes.shape[-1])]
    return np.stack(out, axis=-1).reshape((size, size) + a.shape[2:])


def snap(size: float) -> float:
    """Nearest power of two (in log space), 0.5 m ... 64 m."""
    return float(2.0 ** np.clip(np.rint(np.log2(size)), -1, 6))


def first(d: Path, *names: str) -> Path | None:
    for n in names:
        if (d / n).exists():
            return d / n
    return None


def pack(name: str, spec: dict) -> dict:
    d = RAW / "textures" / spec["source"] / spec["id"]
    color = load(first(d, "diffuse.jpg", "color.jpg"), "RGB")
    normal = load(first(d, "normal_gl.jpg"), "RGB")
    arm = first(d, "arm.jpg")
    if arm is not None:
        a = load(arm, "RGB")
        ao, rough = a[..., 0], a[..., 1]
    else:
        ao_p = first(d, "ao.jpg")
        ao = load(ao_p, "L") if ao_p else np.ones(color.shape[:2], np.float32)
        r_p = first(d, "roughness.jpg")
        rough = load(r_p, "L") if r_p else np.full(color.shape[:2], 0.85, np.float32)
    disp_p = first(d, "displacement.jpg")
    disp = load(disp_p, "L") if disp_p else color.mean(axis=-1)

    if ao.shape != color.shape[:2]:
        ao = np.ones(color.shape[:2], np.float32)
    lin = srgb_to_linear(color) * (1.0 - AO_BAKE * (1.0 - ao[..., None]))
    lo, hi = np.percentile(disp, [1.0, 99.0])
    height = np.clip((disp - lo) / max(hi - lo, 1e-4), 0.0, 1.0)
    nvec = normal * 2.0 - 1.0

    mean = lin.reshape(-1, 3).mean(axis=0)
    info = {
        "name": name,
        "group": spec.get("group", "misc"),
        "size": snap(spec["size"]),
        "mean": [round(float(x), 4) for x in mean],
        "rough": round(float(np.clip(rough.mean(), 0.05, 1.0)), 3),
        "source": f'{spec["source"]}:{spec["id"]}',
    }
    for size in SIZES:
        a = resize(lin, size)
        n = resize(nvec, size // 2)
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
        h = resize(height[..., None], size // 2)[..., 0]
        albedo = np.clip(np.rint(linear_to_srgb(a) * 255.0), 0, 255).astype(np.uint8)
        nh = np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, h])
        nh = np.clip(np.rint(nh * 255.0), 0, 255).astype(np.uint8)
        Image.fromarray(albedo).save(OUT / f"{name}_{size}_a.webp", quality=86, method=6)
        Image.fromarray(nh).save(OUT / f"{name}_{size}_n.jpg", quality=88, subsampling=0, optimize=True)
    return info


def main():
    groups = None
    if "--group" in sys.argv:
        groups = set(sys.argv[sys.argv.index("--group") + 1].split(","))
    OUT.mkdir(parents=True, exist_ok=True)
    infos = []
    for name, spec in MATERIALS.items():
        if groups and spec.get("group") not in groups:
            continue
        info = pack(name, spec)
        infos.append(info)
        log(f"{name:22s} {info['size']:5.1f} m  mean {info['mean']}  rough {info['rough']}")
    manifest = OUT / "materials.json"
    write_json(manifest, {"sizes": list(SIZES), "materials": infos})
    for size in SIZES:
        total = sum(p.stat().st_size for p in OUT.glob(f"*_{size}_*"))
        log(f"{size} px set: {total / 1e6:.1f} MB")

    if "--sheet" in sys.argv:
        tiles = [Image.open(OUT / f"{i['name']}_512_a.webp").resize((256, 256)) for i in infos]
        cols = 7
        rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 256, rows * 256), (20, 20, 20))
        for k, t in enumerate(tiles):
            sheet.paste(t, ((k % cols) * 256, (k // cols) * 256))
        sheet.save(WORK / "materials_packed.png")


if __name__ == "__main__":
    main()
