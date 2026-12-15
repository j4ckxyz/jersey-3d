"""Step 8: street lamps.

OpenStreetMap has almost no lamps for Jersey (18 at the time of writing) but it does say which
roads are lit on a few hundred ways, and the plan of step 5 knows which streets are built-up.
From those this step stands a lamp every 25 - 45 m along the streets that are lit:

  lit=yes / lit=no on the way          as mapped
  main roads, streets and estate roads lit where the plan calls them urban; country lanes are dark
  pedestrian streets                   lit, by post-top lanterns (or brackets on the walls where narrow)
  paths and cycle tracks               only where mapped as lit

Each lamp is put at the back of the pavement (or on the verge), clear of buildings, and gets the
road's own height. Written to public/data/lights.bin, 16 bytes a lamp:

  f32 x, f32 z   world metres (x = E - 40000, z = 70000 - N)
  f32 y          the ground under it, metres above datum
  u8  type       0 road column (8 m), 1 main road column (10 m), 2 estate column (6 m),
                 3 bracket on a wall (6 m), 4 post-top lantern (4.5 m),
                 5 not a lamp: the light a shop window spills on the pavement before it
  u8  heading    the way its arm points, towards the road: 256 steps clockwise from +z
  u16 seed

Shop fronts (buildings the plan gives shop windows, on the sides that face a street) get one
entry of type 5 every 5 m or so; the viewer lights the pavement with them while the shops are lit.

    build_lights.py            (after build_town.py; needs its plan)
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import pickle
import struct
import zlib
from collections import Counter

import numpy as np
import shapely
from shapely.geometry import Point
from shapely.strtree import STRtree

from common import OUT, WORK, log
from town import Building, Road  # noqa: F401  (the plan is pickled with these)

PLAN = WORK / "town.pkl"

ROAD, MAIN, ESTATE, WALL, POST, SHOP = 0, 1, 2, 3, 4, 5
NAMES = ["road", "main", "estate", "wall", "post", "shop"]

# kind -> (type, spacing m, both sides staggered)
RULES = {
    "trunk": (MAIN, 34.0, True),
    "trunk_link": (MAIN, 34.0, False),
    "primary": (MAIN, 34.0, False),
    "primary_link": (ROAD, 34.0, False),
    "secondary": (ROAD, 34.0, False),
    "tertiary": (ROAD, 34.0, False),
    "tertiary_link": (ROAD, 34.0, False),
    "residential": (ESTATE, 36.0, False),
    "unclassified": (ESTATE, 36.0, False),
    "living_street": (ESTATE, 36.0, False),
    "busway": (ROAD, 34.0, False),
    "pedestrian": (POST, 22.0, True),
    "service": (ESTATE, 42.0, False),
    "footway": (POST, 26.0, False),
    "cycleway": (POST, 28.0, False),
    "path": (POST, 28.0, False),
    "steps": (POST, 18.0, False),
}
# lit unless mapped otherwise, where the plan calls the street urban
URBAN_LIT = {"trunk", "trunk_link", "primary", "primary_link", "secondary", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "busway"}
ORDER = ["trunk", "primary", "trunk_link", "primary_link", "secondary", "tertiary", "tertiary_link", "busway", "pedestrian", "residential", "unclassified", "living_street", "service", "cycleway", "footway", "path", "steps"]
MIN_GAP = 15.0


def h32(*a) -> int:
    return zlib.crc32(":".join(str(x) for x in a).encode())


def main():
    plan = pickle.load(open(PLAN, "rb"))
    roads: list[Road] = plan["roads"]
    blds: list[Building] = plan["buildings"]
    lines = pickle.load(open(WORK / "osm" / "lines.pkl", "rb"))
    tags = {l["id"]: l["tags"] for l in lines if "highway" in l["tags"]}
    del lines

    polys = [b.poly for b in blds]
    tree = STRtree(polys)

    def clear(e: float, n: float, margin: float) -> bool:
        p = Point(e, n)
        for i in tree.query(p.buffer(margin)):
            if polys[i].distance(p) < margin:
                return False
        return True

    grid: dict[tuple[int, int], list[tuple[float, float]]] = {}

    def crowded(e: float, n: float, gap: float) -> bool:
        cx, cy = int(e // 16), int(n // 16)
        for ix in range(cx - 2, cx + 3):
            for iy in range(cy - 2, cy + 3):
                for pe, pn in grid.get((ix, iy), ()):
                    if (pe - e) ** 2 + (pn - n) ** 2 < gap * gap:
                        return True
        return False

    out: list[tuple[float, float, float, int, int, int]] = []
    why = Counter()
    rank = {k: i for i, k in enumerate(ORDER)}
    for r in sorted((r for r in roads if r.kind in RULES), key=lambda r: (rank[r.kind], r.id)):
        t = tags.get(r.id, {})
        lit = t.get("lit")
        if lit in ("no", "disused"):
            continue
        if lit not in ("yes", "24/7", "automatic", "limited", "sunset-sunrise", "dusk-dawn"):
            if not r.urban:
                continue
            if r.kind == "service":
                # estate roads and yards, not drives, alleys or the aisles of car parks
                if t.get("service") is not None or r.s[-1] < 140.0 or t.get("access") in ("private", "no"):
                    continue
            elif r.kind not in URBAN_LIT and r.kind != "pedestrian":
                continue
        kind, spacing, both = RULES[r.kind]
        length = float(r.s[-1])
        if length < 12.0:
            continue
        if r.kind in ("residential", "unclassified", "living_street") and r.half >= 3.4 and lit == "yes":
            kind = ROAD
        if kind == MAIN and r.half < 3.2:
            kind = ROAD
        # narrow pedestrian streets are lit from the walls
        narrow = r.kind == "pedestrian" and r.half < 3.6
        n = max(1, int(round(length / spacing)))
        step = length / n
        first = step * (0.25 + 0.5 * (h32(r.id, "o") & 0xFFFF) / 65535)
        side0 = 1 if (h32(r.id, "s") & 1) else -1
        # prefer the side that has a pavement
        if r.pave[0] > 0 and r.pave[1] == 0:
            side0 = 1
        elif r.pave[1] > 0 and r.pave[0] == 0:
            side0 = -1
        for k in range(n):
            s = first + k * step
            if s > length - 1.0:
                break
            i = int(np.searchsorted(r.s, s)) - 1
            i = max(0, min(len(r.s) - 2, i))
            f = (s - r.s[i]) / max(r.s[i + 1] - r.s[i], 1e-6)
            c = r.pts[i] + (r.pts[i + 1] - r.pts[i]) * f
            d = r.pts[i + 1] - r.pts[i]
            d = d / max(float(np.hypot(*d)), 1e-9)
            left = np.array([-d[1], d[0]])  # to the left of the direction of travel, in (E, N)
            z = float(r.z[i] + (r.z[i + 1] - r.z[i]) * f) if r.z is not None else 0.0
            side = side0 * (-1 if (both and k % 2) else 1)
            placed = False
            for sd in (side, -side):
                pave = r.pave[0] if sd > 0 else r.pave[1]
                want = r.half + (pave - 0.3 if pave > 0.8 else 0.65)
                if narrow:
                    want = r.half + 0.6
                kind_here = kind
                off = want
                # step back towards the road until clear of the houses
                while off > r.half * 0.55 and not clear(c[0] + left[0] * sd * off, c[1] + left[1] * sd * off, 0.3):
                    off -= 0.25
                if off <= r.half * 0.55:
                    continue
                if off < want - 0.1:
                    # hard against a wall: a bracket on it, unless a post still fits beside the road
                    if kind in (POST,) or off < r.half - 0.2 or narrow:
                        kind_here = WALL
                elif narrow:
                    continue  # no wall here to carry it; try the other side
                e = c[0] + left[0] * sd * off
                nn = c[1] + left[1] * sd * off
                if crowded(e, nn, MIN_GAP if kind_here != POST else 11.0):
                    why["too close to another"] += 1
                    placed = True  # (the lamp that is there lights this spot)
                    break
                grid.setdefault((int(e // 16), int(nn // 16)), []).append((e, nn))
                # the arm points back at the road: -left * sd in (E, N); world z runs south
                ax, az = -left[0] * sd, left[1] * sd
                heading = int(round(np.arctan2(ax, az) / (2 * np.pi) * 256)) % 256
                out.append((e - 40000.0, 70000.0 - nn, z, kind_here, heading, h32(r.id, k) & 0xFFFF))
                why[NAMES[kind_here]] += 1
                placed = True
                break
            if not placed:
                why["no room"] += 1

    # --- shop fronts -------------------------------------------------------------------------------
    from scipy.spatial import cKDTree

    streets = [r for r in roads if r.kind in URBAN_LIT or r.kind in ("pedestrian", "footway")]
    street_pts = np.vstack([r.pts for r in streets])
    kd = cKDTree(street_pts)
    for bi, b in enumerate(blds):
        if not b.shops:
            continue
        ring = np.asarray(b.poly.exterior.coords)
        if len(ring) < 4:
            continue
        ccw = shapely.is_ccw(b.poly.exterior)
        for k in range(len(ring) - 1):
            a, c = ring[k], ring[k + 1]
            d = c - a
            length = float(np.hypot(*d))
            if length < 3.0:
                continue
            d = d / length
            # outward: to the right of a ring that runs anticlockwise
            nrm = np.array([d[1], -d[0]]) if ccw else np.array([-d[1], d[0]])
            mid = (a + c) / 2
            dist, _ = kd.query(mid + nrm * 4.0)
            if dist > 6.5:
                continue
            # (and not into the house next door)
            if not clear(mid[0] + nrm[0] * 1.5, mid[1] + nrm[1] * 1.5, 0.4):
                continue
            n = max(1, int(round(length / 5.0)))
            for j in range(n):
                p = a + d * (length * (j + 0.5) / n) + nrm * 1.2
                heading = int(round(np.arctan2(nrm[0], -nrm[1]) / (2 * np.pi) * 256)) % 256
                out.append((p[0] - 40000.0, 70000.0 - p[1], float(b.base), SHOP, heading, h32(bi, k, j) & 0xFFFF))
                why["shop"] += 1

    out.sort(key=lambda l: (int(l[1] // 512), int(l[0] // 512)))
    buf = bytearray(b"JLT1" + struct.pack("<I", len(out)))
    for x, zz, y, kind, heading, seed in out:
        buf += struct.pack("<fffBBH", x, zz, y, kind, heading, seed)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "lights.bin").write_bytes(bytes(buf))
    log(f"lamps: {len(out)} -> lights.bin ({len(buf) / 1024:.0f} kB)  {dict(why)}")


if __name__ == "__main__":
    main()
