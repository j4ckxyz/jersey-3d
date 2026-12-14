"""Meshes of the roads and buildings planned by town.py, cut into the 512 m tiles the client streams.

Road tile  (roads/<tx>_<ty>.bin): gzip of
    'JRD2' | u32 quads | u32 of them solid | quads x 4 vertices x 8 u16
    vertex: x, z (tile-local, see QUANT), y (height code), v (cm along the road, wrapped), u (cm across + 32768),
            half width (cm), surface (index into SURFACES), flags (markings ...)
    A quad is (left, right) at its start then at its end; seen from above its corners 0, 1, 2 run anticlockwise.
    The quads lying on the ground come first, in the order they are to be painted (busier roads last); the
    solid ones (bridge decks and their sides, which stand clear of the ground) come last.
Building tile (buildings/<tx>_<ty>.bin): gzip of
    'JBD1' | u32 vertices | u32 indices | u32 wall segments | u32 of them inferred
    vertices x 10 u16: x, z, y, normal (octahedral, 2 x 8 bit), u, v (cm + 32768),
            material | flags << 8, wall length (0.25 m) | storeys << 8, storey height (5 cm) | seed << 8, colour (5-6-5)
    indices x u32
    segments x 4 u16 (x0, z0, x1, z1): the walls in plan, for collisions; the inferred ones last
"""
from __future__ import annotations

import gzip
import math
import pickle
import shutil
import struct

import mapbox_earcut as earcut
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box

from common import H_OFFSET, H_SCALE, OUT, ROOT_E0, ROOT_N0, ROOT_SIZE, WORK, log, write_json
from town import (
    FLAG_BRIDGE, FLAG_JUNCTION, FLAG_KERB_L, FLAG_KERB_R, FLAG_PAVEMENT, MARK_CENTRE, MARK_EDGE, MARK_LANES, MARK_YELLOW, ROOFS, STEP, STYLES, SURFACES, WALLS,
    Building, Road, bilinear, frame_of, rnd, to_px,
)

TILE = 512.0
LEVEL = 6
ROAD_PAD = 64.0
BLD_PAD = 256.0
V_WRAP = 36.0  # the distance along a road is stored modulo this (a multiple of every dash pattern)
KERB = 0.11


def tile_of(e: float, n: float) -> tuple[int, int]:
    return int(math.floor((e - ROOT_E0) / TILE)), int(math.floor((ROOT_N0 + ROOT_SIZE - n) / TILE))


def quant_xz(e, n, tx, ty, pad):
    lx = np.asarray(e) - (ROOT_E0 + tx * TILE)
    lz = (ROOT_N0 + ROOT_SIZE - ty * TILE) - np.asarray(n)
    k = 65535.0 / (TILE + 2 * pad)
    return np.clip(np.rint((lx + pad) * k), 0, 65535), np.clip(np.rint((lz + pad) * k), 0, 65535)


def quant_y(y):
    return np.clip(np.rint((np.asarray(y) - H_OFFSET) / H_SCALE), 0, 65535)


# ---------------------------------------------------------------------------------------------
# roads
# ---------------------------------------------------------------------------------------------


def junction_zones(roads: list[Road]) -> list[list[tuple[float, float, int]]]:
    """For every road, the stretches (from, to, kind) where another meets it: kind 1 = this road ends on the
    other, 2 = the other joins this one part way along."""
    lines = pickle.load(open(WORK / "osm" / "lines.pkl", "rb"))
    index = {r.id: i for i, r in enumerate(roads)}
    through: dict[int, list[int]] = {}
    for l in lines:
        i = index.get(l["id"])
        if i is not None:
            for nd in l["nodes"][1:-1]:
                through.setdefault(nd, []).append(i)
    ends: dict[int, list[tuple[int, bool]]] = {}
    for i, r in enumerate(roads):
        ends.setdefault(r.ends[0], []).append((i, True))
        ends.setdefault(r.ends[1], []).append((i, False))
    zones: list[list[tuple[float, float, int]]] = [[] for _ in roads]
    geoms: dict[int, LineString] = {}
    for node, lst in ends.items():
        members = lst + [(j, None) for j in through.get(node, [])]
        if len(members) < 2:
            continue
        for i, start in lst:
            r = roads[i]
            if r.prio < 1:
                continue
            others = [roads[j] for j, _ in members if j != i and roads[j].prio >= 1]
            if not others:
                continue
            reach = max(o.half + max(o.pave) for o in others) + 0.4
            zones[i].append((0.0, reach, 1) if start else (r.s[-1] - reach, r.s[-1], 1))
            p = Point(r.pts[0] if start else r.pts[-1])
            for j in through.get(node, []):
                if j == i:
                    continue
                g = geoms.get(j)
                if g is None:
                    g = geoms[j] = LineString(roads[j].pts)
                at = g.project(p)
                zones[j].append((at - r.half - max(r.pave) - 0.6, at + r.half + max(r.pave) + 0.6, 2))
    return zones


def write_roads(roads: list[Road]) -> None:
    shaped = np.load(WORK / "height_2m.npy", mmap_mode="r")
    zones = junction_zones(roads)
    tiles: dict[tuple[int, int], list[np.ndarray]] = {}
    solid: dict[tuple[int, int], list[np.ndarray]] = {}
    S = {name: i for i, name in enumerate(SURFACES)}

    def emit(tx, ty, e, n, y, v, u, half, kind, flags):
        """One quad: arrays of 4 values each (left0, right0, left1, right1)."""
        x, z = quant_xz(e, n, tx, ty, ROAD_PAD)
        rec = np.empty((4, 8), dtype=np.uint16)
        rec[:, 0] = x
        rec[:, 1] = z
        rec[:, 2] = quant_y(y)
        rec[:, 3] = np.clip(np.rint(np.asarray(v) * 100), 0, 65535)
        rec[:, 4] = np.clip(np.rint(np.asarray(u) * 100) + 32768, 0, 65535)
        rec[:, 5] = int(min(65535, round(half * 100)))
        rec[:, 6] = kind
        rec[:, 7] = flags
        (solid if flags & FLAG_BRIDGE else tiles).setdefault((tx, ty), []).append(rec)

    order = sorted(range(len(roads)), key=lambda i: roads[i].prio)
    for i in order:
        r = roads[i]
        p, s = r.pts, r.s
        n = len(p)
        t = np.gradient(p, axis=0)
        t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
        left = np.column_stack([-t[:, 1], t[:, 0]])
        kind = S[r.surface]
        pl, pr = r.pave
        bridge = FLAG_BRIDGE if r.bridge else 0
        base_flags = r.marks | bridge | (FLAG_KERB_L if pl > 0 else 0) | (FLAG_KERB_R if pr > 0 else 0)
        # clear of the ground, and the busier road on top where two cross
        lift = 0.03 + 0.005 * r.prio

        def edge(off):
            q = p + left * off
            if r.bridge:
                return q, r.z + lift
            c, rr = to_px(q[:, 0], q[:, 1])
            return q, bilinear(shaped, c, rr) + lift

        L, yl = edge(r.half)
        R, yr = edge(-r.half)
        if not r.bridge:
            # a road is level from side to side
            mid = 0.5 * (yl + yr)
            yl = yr = mid
        zl = zones[i]
        in_zone = lambda a, b, kinds: any(a < z1 and b > z0 and k in kinds for z0, z1, k in zl)  # noqa: E731
        if pl > 0:
            PL, _ = edge(r.half + pl)
        if pr > 0:
            PR, _ = edge(-r.half - pr)
        for k in range(n - 1):
            a, b = s[k], s[k + 1]
            tx, ty = tile_of(*(0.5 * (p[k] + p[k + 1])))
            v0 = a % V_WRAP
            v = [v0, v0, v0 + (b - a), v0 + (b - a)]
            fl = base_flags | (FLAG_JUNCTION if in_zone(a, b, (1, 2)) else 0)
            emit(tx, ty, [L[k, 0], R[k, 0], L[k + 1, 0], R[k + 1, 0]], [L[k, 1], R[k, 1], L[k + 1, 1], R[k + 1, 1]], [yl[k], yr[k], yl[k + 1], yr[k + 1]], v, [r.half, -r.half, r.half, -r.half], r.half, kind, fl)
            # pavements, broken where a side road comes in and where this road runs out onto another
            for side, w, P, E, ye in ((1, pl, PL if pl > 0 else None, L, yl), (-1, pr, PR if pr > 0 else None, R, yr)):
                if w <= 0 or in_zone(a, b, (1, 2)):
                    continue
                top = [ye[k] + KERB, ye[k] + KERB, ye[k + 1] + KERB, ye[k + 1] + KERB]
                # (the corner on the left of the direction of travel first, so that the quad faces up)
                A, B = (P, E) if side > 0 else (E, P)
                ua, ub = (r.half + w, r.half) if side > 0 else (-r.half, -(r.half + w))
                emit(tx, ty, [A[k, 0], B[k, 0], A[k + 1, 0], B[k + 1, 0]], [A[k, 1], B[k, 1], A[k + 1, 1], B[k + 1, 1]], top, v, [ua, ub, ua, ub], r.half + w, S["paving"], bridge | FLAG_PAVEMENT)
                # the kerb: a stone face down to the road, looking towards the middle of it
                k0, k1 = (k, k + 1) if side > 0 else (k + 1, k)
                vv = (v[0], v[2]) if side > 0 else (v[2], v[0])
                emit(tx, ty, [E[k0, 0], E[k0, 0], E[k1, 0], E[k1, 0]], [E[k0, 1], E[k0, 1], E[k1, 1], E[k1, 1]], [ye[k0] + KERB, ye[k0], ye[k1] + KERB, ye[k1]], [vv[0], vv[0], vv[1], vv[1]], [0.12, 0.0, 0.12, 0.0], 0.12, S["kerb"], bridge | FLAG_PAVEMENT)
            if r.bridge:
                # the sides of the deck, and a parapet
                for E, ye in ((L, yl), (R, yr)):
                    emit(tx, ty, [E[k, 0], E[k, 0], E[k + 1, 0], E[k + 1, 0]], [E[k, 1], E[k, 1], E[k + 1, 1], E[k + 1, 1]], [ye[k] + 1.1, ye[k] - 0.9, ye[k + 1] + 1.1, ye[k + 1] - 0.9], v, [2.0, 0.0, 2.0, 0.0], 2.0, S["concrete"], bridge)
        # give-way lines (yellow in Jersey) across the lane that arrives at the junction
        for d in r.stop:
            at = d if d > 0 else s[-1] + d
            if not (0.5 < at < s[-1] - 0.5):
                continue
            e = float(np.interp(at, s, p[:, 0]))
            nn = float(np.interp(at, s, p[:, 1]))
            tt = np.array([np.interp(at, s, t[:, 0]), np.interp(at, s, t[:, 1])])
            tt /= max(np.hypot(*tt), 1e-9)
            ll = np.array([-tt[1], tt[0]])
            y = float(np.interp(at, s, 0.5 * (yl + yr))) + 0.012
            narrow = r.half < 2.3 or not (r.marks & MARK_CENTRE)
            # arriving at the start of the way means travelling against its direction: the near lane is on its right
            u0, u1 = (-(r.half - 0.15), r.half - 0.15) if narrow else ((0.08, r.half - 0.15) if d < 0 else (-(r.half - 0.15), -0.08))
            c = np.array([e, nn])
            q = [c + ll * u1 - tt * 0.1, c + ll * u0 - tt * 0.1, c + ll * u1 + tt * 0.1, c + ll * u0 + tt * 0.1]
            tx, ty = tile_of(e, nn)
            emit(tx, ty, [w[0] for w in q], [w[1] for w in q], [y] * 4, [0, 0, 0.2, 0.2], [u1, u0, u1, u0], r.half, S["paint_yellow"], bridge)

    out = OUT / "roads"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    index = []
    total = 0
    quads = 0
    most = 0
    for tx, ty in sorted(set(tiles) | set(solid)):
        flat = tiles.get((tx, ty), [])
        deck = solid.get((tx, ty), [])
        a = np.concatenate(flat + deck)
        nq = len(a) // 4
        ns = len(deck)
        blob = gzip.compress(b"JRD2" + struct.pack("<II", nq, ns) + a.astype("<u2").tobytes(), compresslevel=9, mtime=0)
        (out / f"{tx}_{ty}.bin").write_bytes(blob)
        index.append([tx, ty, nq])
        total += len(blob)
        quads += nq
        most = max(most, nq)
    write_json(
        out / "meta.json",
        {
            "level": LEVEL, "pad": ROAD_PAD, "vWrap": V_WRAP, "kerb": KERB, "surfaces": SURFACES,
            "height": {"scale": H_SCALE, "offset": H_OFFSET},
            "flags": {"centre": MARK_CENTRE, "edge": MARK_EDGE, "yellow": MARK_YELLOW, "lanes": MARK_LANES, "bridge": FLAG_BRIDGE, "junction": FLAG_JUNCTION, "kerbLeft": FLAG_KERB_L, "kerbRight": FLAG_KERB_R, "pavement": FLAG_PAVEMENT},
            "tiles": index, "quads": quads, "mostQuads": most, "credit": "Roads: OpenStreetMap contributors (ODbL)",
        },
    )
    log(f"roads: {quads} quads in {len(index)} tiles, {total / 1e6:.2f} MB")


# ---------------------------------------------------------------------------------------------
# buildings
# ---------------------------------------------------------------------------------------------

BIG = 1.0e4


def oct16(n: np.ndarray) -> int:
    """Unit vector (world x, y, z) -> octahedral code, 8 bits each."""
    x, y, z = (float(v) for v in n)
    s = abs(x) + abs(y) + abs(z) or 1.0
    px, pz = x / s, z / s
    if y < 0:
        px, pz = (1 - abs(pz)) * (1 if px >= 0 else -1), (1 - abs(px)) * (1 if pz >= 0 else -1)
    a = int(round((px * 0.5 + 0.5) * 255))
    b = int(round((pz * 0.5 + 0.5) * 255))
    return a | (b << 8)


def rgb565(c) -> int:
    r, g, b = (min(1.0, max(0.0, v)) ** 0.5 for v in c)  # stored as square roots: finer steps in the darks
    return (int(round(r * 31)) << 11) | (int(round(g * 63)) << 5) | int(round(b * 31))


class Mesh:
    def __init__(self):
        self.v: list[tuple] = []
        self.i: list[int] = []
        self.seg: list[tuple] = []
        self.seg_inferred: list[tuple] = []

    def add(self, pos, normal, uv, p0, p1, p2, colour) -> int:
        """pos: (E, N, height); normal: (nE, nN, up)."""
        self.v.append((pos[0], pos[1], pos[2], normal[0], normal[2], -normal[1], uv[0], uv[1], p0, p1, p2, colour))
        return len(self.v) - 1

    def tri(self, a, b, c):
        # counter-clockwise seen from the side the normal of the first corner points to (world: x = E, z = -N)
        pa, pb, pc = (np.array([self.v[k][0], self.v[k][2], -self.v[k][1]]) for k in (a, b, c))
        n = np.cross(pb - pa, pc - pa)
        want = np.array(self.v[a][3:6])
        if float(np.dot(n, want)) < 0:
            b, c = c, b
        self.i += [a, b, c]


def roof_height(kind: str, eave: float, tan: float, ha: float, hb: float):
    """Height of the roof surface over a point given along (A) and across (B) the building's frame."""
    if kind in ("gable", "glass"):
        return lambda A, B: eave + tan * (hb - abs(B))
    if kind == "hip":
        return lambda A, B: eave + tan * min(hb - abs(B), ha - abs(A))
    if kind == "pyramid":
        return lambda A, B: eave + tan * min(hb - abs(B), (ha - abs(A)) * hb / ha)
    return lambda A, B: eave


def roof_pieces(kind: str, ha: float, hb: float):
    """The plane facets of a roof in the building's frame: (region polygon, d height / dA, d height / dB) per unit tan."""
    if kind in ("gable", "glass"):
        return [(box(-BIG, 0, BIG, BIG), 0.0, -1.0), (box(-BIG, -BIG, BIG, 0), 0.0, 1.0)]
    if kind in ("hip", "pyramid"):
        r = ha - hb if kind == "hip" else 0.0
        k = 1.0 if kind == "hip" else hb / ha
        s = 1.0 if kind == "hip" else ha / hb  # plan slope of the hip lines: |A| = r + s |B| ... for a pyramid they run to the corners
        return [
            (Polygon([(-r, 0), (r, 0), (r + s * BIG, BIG), (-r - s * BIG, BIG)]), 0.0, -1.0),
            (Polygon([(-r, 0), (-r - s * BIG, -BIG), (r + s * BIG, -BIG), (r, 0)]), 0.0, 1.0),
            (Polygon([(r, 0), (r + s * BIG, -BIG), (r + s * BIG, BIG)]), -k, 0.0),
            (Polygon([(-r, 0), (-r - s * BIG, BIG), (-r - s * BIG, -BIG)]), k, 0.0),
        ]
    return [(box(-BIG, -BIG, BIG, BIG), 0.0, 0.0)]


def skeleton_roof(local, over: float, eave: float, tan: float, rise: float):
    """A pitched roof on any outline: level eaves all round, hips and valleys where the slopes meet.

    Built as terraces between inward offsets of the outline (mitred, so the slopes meet as planes).
    `rise`: where the slopes stop and a flat top takes over (0: they run on until they meet).
    Yields triangles as (points [3 x 2] in the building's frame, heights [3], kind, eave direction),
    kind 0: a slope, 1: the flat top, 2: a level strip where slopes met between two offsets.
    """
    p0 = local.buffer(over, join_style="mitre", mitre_limit=2.0) if over > 0 else local
    z0 = eave - tan * over
    d_max = (rise + tan * over) / tan if rise > 0 else 1e9
    # how far in the outline reaches: a first guess from its area and perimeter
    reach = min(d_max, 2.0 * p0.area / max(p0.length, 1e-6) * 1.6 + 0.5)
    step = min(1.5, max(0.55, reach / 4.0))
    out = []

    def tris_of(poly, inner, h_out, h_in, flat_kind):
        poly = shapely.geometry.polygon.orient(poly, 1.0)
        ring_list = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
        ring_list = [r for r in ring_list if len(r) >= 3]
        if not ring_list:
            return
        pts = np.concatenate(ring_list)
        ends = np.cumsum([len(r) for r in ring_list]).astype(np.uint32)
        tri = earcut.triangulate_float64(pts, ends)
        if inner is None:
            lvl = np.zeros(len(pts), bool)
        else:
            lvl = shapely.distance(shapely.points(pts), inner.boundary) < 1e-6
        hh = np.where(lvl, h_in, h_out)
        for k in range(0, len(tri), 3):
            ids = [int(tri[k]), int(tri[k + 1]), int(tri[k + 2])]
            q = pts[ids]
            if abs((q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])) < 1e-6:
                continue
            l3 = lvl[ids]
            if l3.all() or not l3.any():
                out.append((q, hh[ids], flat_kind, None))
                continue
            # the side that lies along one of the two offsets runs parallel to the eaves
            same = [(i, j) for i, j in ((0, 1), (1, 2), (2, 0)) if l3[i] == l3[j]][0]
            d = q[same[1]] - q[same[0]]
            n = float(np.hypot(*d))
            if n < 1e-6:
                continue
            out.append((q, hh[ids], 0, d / n))

    def grow(poly, d):
        """`poly`: what is left of the outline at distance d in from its edge."""
        if d >= d_max - 1e-6:
            tris_of(poly, None, z0 + tan * d, 0.0, 1)
            return
        t = min(step, d_max - d)
        inner = poly.buffer(-t, join_style="mitre", mitre_limit=3.0)
        parts = polygons_of(inner)
        if not parts:
            # the slopes meet within this step: find where, so that the ridge is a line and not a strip
            lo, hi = 0.0, t
            for _ in range(5):
                mid = (lo + hi) / 2
                if polygons_of(poly.buffer(-mid, join_style="mitre", mitre_limit=3.0)):
                    lo = mid
                else:
                    hi = mid
            if lo < 0.04:
                tris_of(poly, None, z0 + tan * d, 0.0, 2)
                return
            inner = shapely.unary_union(polygons_of(poly.buffer(-lo, join_style="mitre", mitre_limit=3.0)))
            for band in polygons_of(poly.difference(inner)):
                tris_of(band, inner, z0 + tan * d, z0 + tan * (d + lo), 2)
            for part in polygons_of(inner):
                tris_of(part, None, z0 + tan * (d + lo), 0.0, 2)
            return
        inner = shapely.unary_union(parts)
        for band in polygons_of(poly.difference(inner)):
            tris_of(band, inner, z0 + tan * d, z0 + tan * (d + t), 2)
        for part in parts:
            grow(part, d + t)

    for part in polygons_of(p0):
        grow(part, 0.0)
    return p0, z0, out


def polygons_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    if g.geom_type in ("MultiPolygon", "GeometryCollection"):
        return [p for p in g.geoms if p.geom_type == "Polygon" and p.area > 1e-4]
    return []


def lines_of(g):
    if g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    if g.geom_type in ("MultiLineString", "GeometryCollection"):
        return [p for p in g.geoms if p.geom_type == "LineString" and p.length > 1e-4]
    return []


def build_one(b: Building, m: Mesh, ground) -> bool:
    fr = frame_of(b.poly)
    if fr is None:
        return False
    c, a, bv, ha, hb = fr
    to_local = lambda xy: np.column_stack([(xy - c) @ a, (xy - c) @ bv])  # noqa: E731
    to_world = lambda A, B: c + a * A + bv * B  # noqa: E731
    local = shapely.transform(b.poly, to_local)
    if not local.is_valid:
        local = local.buffer(0)
        if local.geom_type != "Polygon":
            return False
    local = shapely.geometry.polygon.orient(local, 1.0)
    tan = math.tan(math.radians(b.pitch)) if b.roof != "flat" else 0.0
    eave = b.base + b.levels * b.floor + 0.25
    skel = b.roof == "skel"
    h = roof_height("flat" if skel else b.roof, eave, tan, ha, hb)
    pieces = roof_pieces("flat" if skel else b.roof, ha, hb)
    style = b.style
    flags_wall = (style << 2) | (2 if b.inferred else 0) | (32 if b.shops else 0)
    flags_roof = flags_wall | 1
    col = rgb565(b.colour)
    p1_wall_levels = min(31, b.levels) << 8
    p2 = (int(min(255, max(0, round((b.floor - 2.0) / 0.05))))) | ((b.seed & 0xFF) << 8)
    parapet = 0.45 if b.roof == "flat" and style != STYLES.index("glass") else 0.0
    if skel:
        parapet = -0.05  # the wall stops under the eaves

    # --- walls ---------------------------------------------------------------------------------
    rings = [np.asarray(local.exterior.coords)] + [np.asarray(r.coords) for r in local.interiors]
    for ring in rings:
        for k in range(len(ring) - 1):
            p0, p1 = ring[k], ring[k + 1]
            d = p1 - p0
            L = float(np.hypot(*d))
            if L < 0.05:
                continue
            nrm_l = np.array([d[1], -d[0]]) / L  # outward (the ring runs counter-clockwise; holes clockwise)
            nw = a * nrm_l[0] + bv * nrm_l[1]
            normal = (nw[0], nw[1], 0.0)
            w0, w1 = to_world(*p0), to_world(*p1)
            (m.seg_inferred if b.inferred else m.seg).append((w0[0], w0[1], w1[0], w1[1]))
            g0, g1 = ground(w0), ground(w1)
            bottom = min(g0, g1, b.base) - 0.6
            # cut the wall where the roof above it changes plane, so its top follows the roof exactly
            if b.roof == "flat" or skel:
                parts = [(0.0, 1.0)]
            else:
                cuts = {0.0, 1.0}
                edge = LineString([p0, p1])
                for reg, _, _ in pieces:
                    for ln in lines_of(edge.intersection(reg)):
                        for q in (ln.coords[0], ln.coords[-1]):
                            cuts.add(round(float(np.hypot(q[0] - p0[0], q[1] - p0[1]) / L), 5))
                cs = sorted(cuts)
                parts = [(cs[j], cs[j + 1]) for j in range(len(cs) - 1) if cs[j + 1] - cs[j] > 1e-4]
            lq = int(min(255, max(1, round(L / 0.25))))
            for f0, f1 in parts:
                q0, q1 = p0 + d * f0, p0 + d * f1
                t0 = h(q0[0], q0[1]) + parapet
                t1 = h(q1[0], q1[1]) + parapet
                x0, x1 = to_world(*q0), to_world(*q1)
                mat = b.wall
                ids = [
                    m.add((x0[0], x0[1], bottom), normal, (L * f0, bottom - b.base), mat | (flags_wall << 8), lq | p1_wall_levels, p2, col),
                    m.add((x1[0], x1[1], bottom), normal, (L * f1, bottom - b.base), mat | (flags_wall << 8), lq | p1_wall_levels, p2, col),
                    m.add((x1[0], x1[1], t1), normal, (L * f1, t1 - b.base), mat | (flags_wall << 8), lq | p1_wall_levels, p2, col),
                    m.add((x0[0], x0[1], t0), normal, (L * f0, t0 - b.base), mat | (flags_wall << 8), lq | p1_wall_levels, p2, col),
                ]
                m.tri(ids[0], ids[1], ids[2])
                m.tri(ids[0], ids[2], ids[3])

    # --- roof ----------------------------------------------------------------------------------
    over = 0.0 if b.roof == "flat" else (0.12 if style == STYLES.index("glass") else 0.32)
    plan = local.buffer(over, join_style="mitre", mitre_limit=2.0) if over > 0 else local
    cosp = 1.0 / math.sqrt(1.0 + tan * tan)
    trim = rgb565((0.78, 0.78, 0.76) if style in (STYLES.index("house"), STYLES.index("town")) else (0.3, 0.3, 0.3))
    plan_edge = plan.exterior
    pw = WALLS.index("wood") | (((STYLES.index("plain") << 2) | (2 if b.inferred else 0)) << 8)

    def board(q0, q1, z0, z1):
        """The edge of a roof: a board under the tiles."""
        d = q1 - q0
        L = float(np.hypot(*d))
        if L < 0.05:
            return
        nrm_l = np.array([d[1], -d[0]]) / L
        nw2 = a * nrm_l[0] + bv * nrm_l[1]
        n2 = (nw2[0], nw2[1], 0.0)
        x0, x1 = to_world(*q0), to_world(*q1)
        f = [
            m.add((x0[0], x0[1], z0 - 0.2), n2, (0, 0), pw, 0, p2, trim),
            m.add((x1[0], x1[1], z1 - 0.2), n2, (L, 0), pw, 0, p2, trim),
            m.add((x1[0], x1[1], z1 + 0.02), n2, (L, 0.2), pw, 0, p2, trim),
            m.add((x0[0], x0[1], z0 + 0.02), n2, (0, 0.2), pw, 0, p2, trim),
        ]
        m.tri(f[0], f[1], f[2])
        m.tri(f[0], f[2], f[3])

    if skel:
        p0, z0, tris = skeleton_roof(local, over, eave, tan, b.rise)
        sinp = tan * cosp
        top_mat = ROOFS.index("flat") | (flags_roof << 8)
        slope_mat = b.roofmat | (flags_roof << 8)
        for q, hh, kind, along in tris:
            if kind == 0:
                e1 = np.array([q[1, 0] - q[0, 0], q[1, 1] - q[0, 1], hh[1] - hh[0]])
                e2 = np.array([q[2, 0] - q[0, 0], q[2, 1] - q[0, 1], hh[2] - hh[0]])
                nl = np.cross(e1, e2)
                if nl[2] < 0:
                    nl = -nl
                nl /= np.linalg.norm(nl)
                nw = a * nl[0] + bv * nl[1]
                normal = (nw[0], nw[1], nl[2])
                uvs = [(float(q[j] @ along), (hh[j] - z0) / sinp) for j in range(3)]
                mat = slope_mat
            else:
                normal = (0.0, 0.0, 1.0)
                uvs = [(float(q[j, 0]), float(q[j, 1])) for j in range(3)]
                mat = top_mat if kind == 1 else slope_mat
            ids = []
            for j in range(3):
                w = to_world(q[j, 0], q[j, 1])
                ids.append(m.add((w[0], w[1], float(hh[j])), normal, uvs[j], mat, 0, p2, col))
            m.tri(ids[0], ids[1], ids[2])
        if over > 0:
            for g in polygons_of(p0):
                g = shapely.geometry.polygon.orient(g, 1.0)  # (the edge of a courtyard then faces into it)
                for ring in (g.exterior, *g.interiors):
                    rc = np.asarray(ring.coords)
                    for k in range(len(rc) - 1):
                        board(rc[k], rc[k + 1], z0, z0)
        pieces = []
    for reg, dA, dB in pieces:
        for part in polygons_of(plan.intersection(reg)):
            part = shapely.geometry.polygon.orient(part, 1.0)
            ring_list = [np.asarray(part.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in part.interiors]
            pts = np.concatenate(ring_list)
            ends = np.cumsum([len(r) for r in ring_list]).astype(np.uint32)
            tri = earcut.triangulate_float64(pts, ends)
            nl = np.array([-dA * tan, -dB * tan, 1.0])
            nl /= np.linalg.norm(nl)
            nw = a * nl[0] + bv * nl[1]
            normal = (nw[0], nw[1], nl[2])
            ids = []
            for q in pts:
                w = to_world(q[0], q[1])
                # tiles run across the slope: u along the eaves, v down from the ridge
                if dB != 0:
                    uv = (q[0], (hb + over - abs(q[1])) / cosp)
                elif dA != 0:
                    uv = (q[1], (ha + over - abs(q[0])) / cosp)
                else:
                    uv = (q[0], q[1])
                ids.append(m.add((w[0], w[1], h(q[0], q[1])), normal, uv, b.roofmat | (flags_roof << 8), 0, p2, col))
            for k in range(0, len(tri), 3):
                m.tri(ids[tri[k]], ids[tri[k + 1]], ids[tri[k + 2]])
            # the edge of the roof: a board under the tiles all round
            if over > 0:
                ring = np.asarray(part.exterior.coords)
                for k in range(len(ring) - 1):
                    q0, q1 = ring[k], ring[k + 1]
                    mid = Point((q0 + q1) / 2)
                    if plan_edge.distance(mid) > 1e-3:
                        continue
                    board(q0, q1, h(q0[0], q0[1]), h(q1[0], q1[1]))

    # --- chimneys ------------------------------------------------------------------------------
    if b.chimneys and b.roof in ("gable", "hip"):
        ridge = eave + tan * hb
        if b.roof == "gable":
            spots = [ha - 0.75, -(ha - 0.75)][: b.chimneys]
        else:
            run = ha - hb  # half the length of the ridge of a hipped roof
            spots = [run * 0.6, -run * 0.6][: b.chimneys] if run >= 1.0 else [0.0]
        for k, A in enumerate(spots):
            if not local.contains(Point(A, 0.0)):
                continue
            wa, wb = 0.32 + 0.1 * rnd(b.seed, 40 + k), 0.5 + 0.2 * rnd(b.seed, 50 + k)
            top = ridge + 0.75 + 0.5 * rnd(b.seed, 60 + k)
            bot = ridge - tan * wb - 0.2
            brick = rnd(b.seed, 70) < 0.3 and b.wall in (WALLS.index("render"), WALLS.index("roughcast"))
            mat = (WALLS.index("brick") if brick else b.wall) | (((STYLES.index("plain") << 2) | (2 if b.inferred else 0)) << 8)
            ccol = rgb565((0.8, 0.8, 0.8)) if brick else col
            corners = [(A - wa, -wb), (A + wa, -wb), (A + wa, wb), (A - wa, wb)]
            for j in range(4):
                q0, q1 = np.array(corners[j]), np.array(corners[(j + 1) % 4])
                d = q1 - q0
                L = float(np.hypot(*d))
                nrm_l = np.array([d[1], -d[0]]) / L
                nw2 = a * nrm_l[0] + bv * nrm_l[1]
                n2 = (nw2[0], nw2[1], 0.0)
                x0, x1 = to_world(*q0), to_world(*q1)
                f = [
                    m.add((x0[0], x0[1], bot), n2, (0, 0), mat, 0, p2, ccol),
                    m.add((x1[0], x1[1], bot), n2, (L, 0), mat, 0, p2, ccol),
                    m.add((x1[0], x1[1], top), n2, (L, top - bot), mat, 0, p2, ccol),
                    m.add((x0[0], x0[1], top), n2, (0, top - bot), mat, 0, p2, ccol),
                ]
                m.tri(f[0], f[1], f[2])
                m.tri(f[0], f[2], f[3])
            cap = [m.add((*to_world(*q), top), (0.0, 0.0, 1.0), (q[0], q[1]), mat, 0, p2, ccol) for q in corners]
            m.tri(cap[0], cap[1], cap[2])
            m.tri(cap[0], cap[2], cap[3])
    return True


def write_buildings(blds: list[Building]) -> None:
    shaped = np.load(WORK / "height_2m.npy", mmap_mode="r")

    def ground(w):
        col, row = to_px(w[0], w[1])
        return float(bilinear(shaped, np.array([col]), np.array([row]))[0])

    tiles: dict[tuple[int, int], Mesh] = {}
    skipped = 0
    for n, b in enumerate(blds):
        c = b.poly.centroid
        key = tile_of(c.x, c.y)
        m = tiles.get(key)
        if m is None:
            m = tiles[key] = Mesh()
        try:
            if not build_one(b, m, ground):
                skipped += 1
        except Exception as err:  # a malformed outline must not stop the island
            skipped += 1
            if skipped < 6:
                log("  skipped a building:", repr(err)[:120])
        if n and n % 4000 == 0:
            log(f"  {n} buildings")

    out = OUT / "buildings"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    index = []
    total = verts = tris = 0
    for (tx, ty), m in sorted(tiles.items()):
        if not m.v:
            continue
        v = np.array(m.v, dtype=np.float64)
        rec = np.empty((len(v), 10), dtype=np.uint16)
        rec[:, 0], rec[:, 1] = quant_xz(v[:, 0], v[:, 1], tx, ty, BLD_PAD)
        rec[:, 2] = quant_y(v[:, 2])
        rec[:, 3] = [oct16(nv) for nv in v[:, 3:6]]
        rec[:, 4] = np.clip(np.rint(v[:, 6] * 100) + 32768, 0, 65535)
        rec[:, 5] = np.clip(np.rint(v[:, 7] * 100) + 32768, 0, 65535)
        rec[:, 6:10] = v[:, 8:12].astype(np.uint16)
        idx = np.array(m.i, dtype="<u4")
        segs = np.array(m.seg + m.seg_inferred, dtype=np.float64).reshape(-1, 4)
        sq = np.empty((len(segs), 4), dtype=np.uint16)
        if len(segs):
            sq[:, 0], sq[:, 1] = quant_xz(segs[:, 0], segs[:, 1], tx, ty, BLD_PAD)
            sq[:, 2], sq[:, 3] = quant_xz(segs[:, 2], segs[:, 3], tx, ty, BLD_PAD)
        blob = gzip.compress(
            b"JBD1" + struct.pack("<IIII", len(rec), len(idx), len(segs), len(m.seg_inferred)) + rec.astype("<u2").tobytes() + idx.tobytes() + sq.astype("<u2").tobytes(),
            compresslevel=9, mtime=0,
        )
        (out / f"{tx}_{ty}.bin").write_bytes(blob)
        index.append([tx, ty, len(rec), len(idx) // 3])
        total += len(blob)
        verts += len(rec)
        tris += len(idx) // 3
    write_json(
        out / "meta.json",
        {
            "level": LEVEL, "pad": BLD_PAD, "height": {"scale": H_SCALE, "offset": H_OFFSET},
            "walls": WALLS, "roofs": ROOFS, "styles": STYLES,
            "tiles": index, "count": len(blds) - skipped, "inferred": sum(1 for b in blds if b.inferred),
            "credit": "Buildings: OpenStreetMap contributors (ODbL); houses not on the map are inferred from ESA WorldCover 2021",
        },
    )
    log(f"buildings: {len(blds) - skipped} ({skipped} skipped), {verts} vertices, {tris} triangles in {len(index)} tiles, {total / 1e6:.2f} MB")
