"""Download the CC0 leaf scans (ambientCG "atlas" assets) that the foliage textures are built from.

Each asset is a sheet of single leaves or sprays with colour, opacity and normal maps. Files land
in .cache/raw/textures/ambientcg-atlas/<id>/ and are never committed.

Usage:  python -I pipeline/fetch_foliage.py
"""
from __future__ import annotations

import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import RAW, download, log  # noqa: E402

# which scan stands in for which kind of foliage (see build_foliage.py)
LEAF_SETS = ["LeafSet016", "LeafSet014", "LeafSet010", "LeafSet022", "LeafSet019", "PineNeedles001", "LeafSet001"]
RES = "1K"


def main():
    for asset in LEAF_SETS:
        dest = RAW / "textures" / "ambientcg-atlas" / asset
        if (dest / "color.png").exists() and (dest / "opacity.png").exists():
            continue
        dest.mkdir(parents=True, exist_ok=True)
        z = download(f"https://ambientcg.com/get?file={asset}_{RES}-PNG.zip", dest / "set.zip", min_bytes=100000)
        names = {"_Color.": "color.png", "_Opacity.": "opacity.png", "_NormalGL.": "normal_gl.png", "_Scattering.": "scattering.png"}
        with zipfile.ZipFile(z) as zf:
            for info in zf.infolist():
                base = Path(info.filename).name
                for key, out in names.items():
                    if key in base and base.lower().endswith(".png"):
                        (dest / out).write_bytes(zf.read(info))
        z.unlink()
        log(asset, sorted(p.name for p in dest.iterdir()))


if __name__ == "__main__":
    main()
