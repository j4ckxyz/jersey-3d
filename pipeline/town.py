"""Roads and buildings: what they are, where they stand, how the ground is shaped for them.

Used by build_town.py. Everything is in Jersey Transverse Mercator metres (E, N) and metres
above the Jersey datum.

Sources: OpenStreetMap for road centre lines and building outlines (ODbL). Widths, storeys and
roof shapes are tagged on very few of them, so they are assigned by rule from the kind of road
or building, its size and where it stands - see ROAD_KINDS and classify_building. Only about
four in ten of the island's buildings are in OpenStreetMap; infill_buildings stands plausible
houses along the streets of built-up areas (ESA WorldCover) where the map has none. Those are
marked as inferred in the data: they are a likeness of the street, not a survey of it.
"""
from __future__ import annotations

import math
import pickle
import zlib
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree

from common import BASE_RES, ISL_E0, ISL_N1, RAW, WORK, island_shape, island_transform, log

# ---------------------------------------------------------------------------------------------
# rasters
# ---------------------------------------------------------------------------------------------


def to_px(e, n):
    """JTM -> (col, row) on the island 2 m lattice (fractional)."""
    return (np.asarray(e) - ISL_E0) / BASE_RES, (ISL_N1 - np.asarray(n)) / BASE_RES


def bilinear(a: np.ndarray, col, row) -> np.ndarray:
    col = np.clip(np.asarray(col, dtype=np.float64), 0, a.shape[1] - 1.001)
    row = np.clip(np.asarray(row, dtype=np.float64), 0, a.shape[0] - 1.001)
    c0 = np.floor(col).astype(np.int64)
    r0 = np.floor(row).astype(np.int64)
    fc = col - c0
    fr = row - r0
    top = a[r0, c0] * (1 - fc) + a[r0, c0 + 1] * fc
    bot = a[r0 + 1, c0] * (1 - fc) + a[r0 + 1, c0 + 1] * fc
    return top * (1 - fr) + bot * fr


def nearest(a: np.ndarray, col, row):
    c = np.clip(np.rint(col).astype(np.int64), 0, a.shape[1] - 1)
    r = np.clip(np.rint(row).astype(np.int64), 0, a.shape[0] - 1)
    return a[r, c]


def rasterize(geoms, value=1, dtype=np.uint8, out=None, all_touched=False):
    from rasterio import features

    if out is None:
        out = np.zeros(island_shape(), dtype=dtype)
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if geoms:
        features.rasterize(((g, value) for g in geoms), out=out, transform=island_transform(), all_touched=all_touched)
    return out


def burn_rect(a: np.ndarray, cx: float, cy: float, t, n, hx: float, hy: float, value=1) -> None:
    """Set the cells of an oriented rectangle (centre, unit axes t and n, half sizes) in a 2 m raster."""
    r = math.hypot(hx, hy)
    c0, r0 = to_px(cx - r, cy + r)
    c1, r1 = to_px(cx + r, cy - r)
    c0, c1 = max(0, int(math.floor(c0))), min(a.shape[1] - 1, int(math.ceil(c1)))
    r0, r1 = max(0, int(math.floor(r0))), min(a.shape[0] - 1, int(math.ceil(r1)))
    if c1 < c0 or r1 < r0:
        return
    cc, rr = np.meshgrid(np.arange(c0, c1 + 1), np.arange(r0, r1 + 1))
    e = ISL_E0 + cc * BASE_RES - cx
    nn = ISL_N1 - rr * BASE_RES - cy
    inside = (np.abs(e * t[0] + nn * t[1]) <= hx + 1.0) & (np.abs(e * n[0] + nn * n[1]) <= hy + 1.0)
    a[r0 : r1 + 1, c0 : c1 + 1][inside] = value


# ---------------------------------------------------------------------------------------------
# roads
# ---------------------------------------------------------------------------------------------

# kind: (carriageway width m, surface, priority, terraform)
ROAD_KINDS = {
    "trunk": (7.2, "asphalt", 9, True),
    "trunk_link": (4.6, "asphalt", 8, True),
    "primary": (6.6, "asphalt", 8, True),
    "primary_link": (4.6, "asphalt", 7, True),
    "secondary": (5.8, "asphalt", 7, True),
    "tertiary": (5.0, "asphalt", 6, True),
    "tertiary_link": (4.2, "asphalt", 5, True),
    "unclassified": (4.0, "asphalt", 5, True),
    "residential": (4.8, "asphalt", 4, True),
    "living_street": (4.0, "asphalt", 4, True),
    "busway": (4.0, "asphalt", 4, True),
    "raceway": (7.0, "asphalt", 3, True),
    "pedestrian": (5.0, "paving", 3, True),
    "service": (3.0, "asphalt", 2, True),
    "track": (2.4, "gravel", 1, True),
    "cycleway": (2.4, "asphalt", 1, False),
    "bridleway": (1.6, "dirt", 0, False),
    "footway": (1.5, "paving", 0, False),
    "path": (1.0, "dirt", 0, False),
    "steps": (1.5, "concrete", 0, False),
}
SURFACES = ["asphalt", "concrete", "paving", "setts", "gravel", "dirt", "kerb", "paint_white", "paint_yellow", "deck"]
SURFACE_OF = {
    "asphalt": "asphalt", "paved": "asphalt", "chipseal": "asphalt", "concrete": "concrete", "concrete:plates": "concrete",
    "concrete:lanes": "concrete", "paving_stones": "paving", "sett": "setts", "cobblestone": "setts", "unhewn_cobblestone": "setts",
    "gravel": "gravel", "fine_gravel": "gravel", "compacted": "gravel", "pebblestone": "gravel", "unpaved": "dirt", "dirt": "dirt",
    "ground": "dirt", "earth": "dirt", "grass": "dirt", "mud": "dirt", "sand": "dirt", "wood": "deck", "metal": "deck",
}
# marking styles (bit flags in a road quad): centre line, edge lines, yellow lines along both kerbs
MARK_CENTRE = 1
MARK_EDGE = 2
MARK_YELLOW = 4
MARK_LANES = 8  # one way, two lanes: a lane line down the middle
FLAG_BRIDGE = 16
FLAG_JUNCTION = 32  # within a junction: no lines
FLAG_KERB_L = 64  # a pavement along the left of the carriageway (its edge is a kerb, not a verge)
FLAG_KERB_R = 128
FLAG_PAVEMENT = 256  # the quad is a pavement (or a kerb): its outer edge is a clean line
STEP = 4.0  # spacing of cross-sections (m)


@dataclass
class Road:
    id: int
    kind: str
    pts: np.ndarray  # (n, 2) E, N
    half: float
    surface: str
    prio: int
    shape: bool
    marks: int = 0
    pave: tuple[float, float] = (0.0, 0.0)  # pavement width on the left and right
    bridge: bool = False
    urban: bool = False
    ends: tuple[int, int] = (0, 0)  # node ids
    z: np.ndarray | None = None
    s: np.ndarray | None = None  # distance along
    stop: list[float] = field(default_factory=list)  # give-way lines: distance from start (negative: from the end)
    name: str = ""


def chaikin(p: np.ndarray, closed: bool, rounds: int = 2) -> np.ndarray:
    """Round the corners of a polyline (its ends stay where they are)."""
    for _ in range(rounds):
        if len(p) < 3:
            return p
        if closed:
            q = np.vstack([p[:-1], p[:1]])
            a = q[:-1] * 0.75 + q[1:] * 0.25
            b = q[:-1] * 0.25 + q[1:] * 0.75
            out = np.empty((len(a) * 2, 2))
            out[0::2] = a
            out[1::2] = b
            p = np.vstack([out, out[:1]])
        else:
            a = p[:-1] * 0.75 + p[1:] * 0.25
            b = p[:-1] * 0.25 + p[1:] * 0.75
            out = np.empty((len(a) * 2, 2))
            out[0::2] = a
            out[1::2] = b
            p = np.vstack([p[:1], out, p[-1:]])
    return p


def resample(p: np.ndarray, step: float) -> tuple[np.ndarray, np.ndarray]:
    seg = np.hypot(*np.diff(p, axis=0).T)
    keep = np.concatenate([[True], seg > 1e-6])
    p = p[keep]
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    total = s[-1]
    n = max(1, int(math.ceil(total / step)))
    t = np.linspace(0, total, n + 1)
    return np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]), t


def load_roads(lines: list[dict], urban_mask: np.ndarray, urban_res: float) -> list[Road]:
    roads: list[Road] = []
    for l in lines:
        t = l["tags"]
        kind = t.get("highway")
        if kind not in ROAD_KINDS or len(l["xy"]) < 2:
            continue
        if t.get("tunnel") == "yes" or t.get("area") == "yes" or t.get("indoor") == "yes" or t.get("covered") == "yes":
            continue
        width, surface, prio, shape = ROAD_KINDS[kind]
        oneway = t.get("oneway") in ("yes", "-1") or t.get("junction") == "roundabout"
        lanes = 0
        try:
            lanes = int(str(t.get("lanes", "0")).split(";")[0])
        except ValueError:
            pass
        if kind == "service":
            sv = t.get("service")
            width = {"driveway": 2.6, "parking_aisle": 4.6, "alley": 2.8}.get(sv, width)
        if lanes >= 1 and prio >= 4:
            width = max(width if lanes >= 2 else 3.4, lanes * 3.05) if not (lanes == 1 and not oneway) else min(width, 4.0)
        if oneway and lanes <= 1 and prio >= 4:
            width = min(width, 4.2)
        try:
            if "width" in t:
                width = max(1.0, min(16.0, float(str(t["width"]).replace("m", "").split()[0])))
        except ValueError:
            pass
        surface = SURFACE_OF.get(t.get("surface", ""), surface)
        if kind == "footway" and "surface" not in t and t.get("footway") not in ("sidewalk", "crossing"):
            surface = "gravel"
        closed = bool(l["closed"]) and len(l["xy"]) > 3
        pts, s = resample(chaikin(np.asarray(l["xy"], dtype=np.float64), closed), STEP)
        if len(pts) < 2 or s[-1] < 1.0:
            continue
        col, row = to_px(pts[:, 0], pts[:, 1])
        k = BASE_RES / urban_res
        urban = float(nearest(urban_mask, col * k, row * k).mean()) > 0.5
        r = Road(l["id"], kind, pts, width / 2, surface, prio, shape, ends=(l["nodes"][0], l["nodes"][-1]), s=s, urban=urban, name=t.get("name", ""))
        r.bridge = t.get("bridge") not in (None, "no")
        # markings
        if surface == "asphalt" and prio >= 6 and not oneway and width >= 4.8:
            r.marks |= MARK_CENTRE
        if oneway and lanes >= 2 and surface == "asphalt":
            r.marks |= MARK_LANES
        if kind in ("trunk", "trunk_link") and surface == "asphalt":
            r.marks |= MARK_EDGE
        if urban and surface == "asphalt" and prio >= 4:
            r.marks |= MARK_YELLOW
        # pavements: as tagged, else both sides of the streets of built-up areas
        sw = t.get("sidewalk", t.get("sidewalk:both"))
        pw = 2.0 if (urban and prio >= 7) else 1.6
        if sw in ("both", "yes"):
            r.pave = (pw, pw)
        elif sw == "left":
            r.pave = (pw, 0.0)
        elif sw == "right":
            r.pave = (0.0, pw)
        elif sw is None and urban and kind in ("primary", "secondary", "tertiary", "residential", "trunk") and surface == "asphalt" and not r.bridge:
            r.pave = (pw, pw) if width >= 4.4 else (pw, 0.0)
        if kind in ("pedestrian", "living_street", "footway", "path", "steps", "cycleway", "bridleway", "track", "service"):
            r.pave = (0.0, 0.0)
        roads.append(r)
    return roads


def design_heights(roads: list[Road], natural: np.ndarray) -> None:
    """The level of each road along its length: the ground it runs over, evened out."""
    for r in roads:
        col, row = to_px(r.pts[:, 0], r.pts[:, 1])
        z = bilinear(natural, col, row)
        n = len(z)
        if r.bridge and n >= 2:
            r.z = np.linspace(z[0], z[-1], n)
            continue
        if n >= 5 and r.shape:
            sigma = 9.0 / STEP
            k = np.exp(-0.5 * (np.arange(-8, 9) / sigma) ** 2)
            k /= k.sum()
            zs = np.convolve(np.pad(z, 8, mode="edge"), k, mode="valid")
            # the ends keep the level of the junction they share with other roads
            w = np.minimum(1.0, np.minimum(r.s, r.s[-1] - r.s) / 14.0)
            z = z + (zs - z) * w
        r.z = z


def find_junctions(roads: list[Road]) -> dict[int, list[tuple[int, bool]]]:
    """node id -> roads ending there (road index, at its start?)."""
    at: dict[int, list[tuple[int, bool]]] = {}
    for i, r in enumerate(roads):
        at.setdefault(r.ends[0], []).append((i, True))
        at.setdefault(r.ends[1], []).append((i, False))
    return at


def mark_give_way(roads: list[Road], lines: list[dict]) -> int:
    """A road that ends on a busier one (or on one that runs straight through) gives way: in
    Jersey that is a yellow line across the road."""
    through: dict[int, list[int]] = {}
    index = {r.id: i for i, r in enumerate(roads)}
    for l in lines:
        i = index.get(l["id"])
        if i is None:
            continue
        for nd in l["nodes"][1:-1]:
            through.setdefault(nd, []).append(i)
    at = find_junctions(roads)
    n = 0
    for i, r in enumerate(roads):
        if r.prio < 4 or r.surface != "asphalt":
            continue
        for start in (True, False):
            node = r.ends[0] if start else r.ends[1]
            others = [j for j in through.get(node, []) if j != i and roads[j].prio >= r.prio]
            others += [j for j, _ in at.get(node, []) if j != i and roads[j].prio > r.prio]
            if not others or r.s[-1] < 12:
                continue
            back = max(roads[j].half for j in others) + 0.6
            r.stop.append(back if start else -back)
            n += 1
    return n


# ---------------------------------------------------------------------------------------------
# buildings
# ---------------------------------------------------------------------------------------------

STYLES = ["house", "town", "modern", "shed", "glass", "historic", "plain", "bunker"]
WALLS = ["render", "roughcast", "granite_rubble", "granite_coursed", "ashlar", "brick", "concrete", "metal", "glass", "wood"]
ROOFS = ["slate", "pantile", "concrete_tile", "corrugated", "flat", "glass"]

# painted render: the colours of Jersey's houses (linear RGB)
RENDER_COLOURS = [
    (0.80, 0.79, 0.74), (0.86, 0.85, 0.80), (0.78, 0.74, 0.62), (0.82, 0.76, 0.60), (0.74, 0.70, 0.62), (0.70, 0.72, 0.72),
    (0.84, 0.72, 0.62), (0.66, 0.74, 0.78), (0.80, 0.80, 0.80), (0.72, 0.66, 0.54), (0.85, 0.80, 0.66), (0.62, 0.68, 0.60),
]


@dataclass
class Building:
    poly: Polygon
    style: int
    levels: int
    roof: str  # gable, hip, flat, pyramid, glass, skel (pitched all round on any outline, see town_mesh.skeleton_roof)
    wall: int
    roofmat: int
    colour: tuple[float, float, float]
    seed: int
    inferred: bool = False
    floor: float = 2.8  # storey height
    pitch: float = 38.0
    base: float = 0.0  # ground level under it
    chimneys: int = 0
    name: str = ""
    rise: float = 0.0  # skel roofs: the height at which the slopes stop and a flat top begins (0: none)
    shops: bool = False  # shop fronts all along the ground floor


def rnd(seed: int, k: int = 0) -> float:
    return (zlib.crc32(f"{seed}:{k}".encode()) & 0xFFFFFF) / 0x1000000


def frame_of(poly: Polygon):
    """Minimum rotated rectangle: centre, unit vector along the long side, across it, half lengths."""
    mrr = poly.minimum_rotated_rectangle
    c = np.asarray(mrr.exterior.coords)[:4]
    e0 = c[1] - c[0]
    e1 = c[2] - c[1]
    l0 = float(np.hypot(*e0))
    l1 = float(np.hypot(*e1))
    if l0 < 1e-6 or l1 < 1e-6:
        return None
    if l0 >= l1:
        a, b, ha, hb = e0 / l0, e1 / l1, l0 / 2, l1 / 2
    else:
        a, b, ha, hb = e1 / l1, e0 / l0, l1 / 2, l0 / 2
    return c.mean(axis=0), a, b, ha, hb


def classify_building(tags: dict, poly: Polygon, seed: int, town: float, landuse: str) -> Building | None:
    """Style, storeys, roof and materials for a mapped building. `town`: 0 countryside .. 1 the middle of St Helier."""
    kind = tags.get("building", "yes")
    area = poly.area
    if area < 6 or kind in ("roof", "ruins", "no"):
        return None
    fr = frame_of(poly)
    if fr is None:
        return None
    _, _, _, ha, hb = fr
    width = hb * 2
    r = lambda k: rnd(seed, k)  # noqa: E731
    style, levels, roof, pitch = "house", 2, "gable", 36.0 + 10 * r(1)
    wall, roofmat = "render", "slate" if r(2) < 0.55 else ("pantile" if r(2) < 0.85 else "concrete_tile")
    colour = RENDER_COLOURS[int(r(3) * len(RENDER_COLOURS))]
    floor = 2.75
    rise = 0.0
    shops = False
    if kind in ("greenhouse", "glasshouse"):
        style, levels, roof, wall, roofmat, pitch, floor = "glass", 1, "glass", "glass", "glass", 24.0, 3.0
    elif kind == "bunker":
        style, levels, roof, wall, roofmat, floor = "bunker", 1, "flat", "concrete", "flat", 3.0
    elif kind in ("garage", "garages", "shed", "hut", "kiosk", "toilets", "service", "carport", "guardhouse") or area < 28:
        style, levels, roof, pitch = "plain", 1, ("flat" if r(4) < 0.45 else "gable"), 22.0
        roofmat = "flat" if roof == "flat" else ("corrugated" if r(5) < 0.4 else "slate")
        floor = 2.5
    elif kind in ("church", "chapel", "cathedral"):
        style, levels, roof, wall, roofmat, pitch, floor = "historic", 2, "gable", "granite_coursed", "slate", 50.0, 4.2
        colour = (0.72, 0.64, 0.56)
    elif kind in ("industrial", "warehouse", "hangar", "manufacture", "barn", "farm_auxiliary", "stable", "farm", "cowshed"):
        farm = kind in ("barn", "farm_auxiliary", "stable", "farm", "cowshed")
        style, levels, roof, pitch, floor = "shed", 1, "gable", 14.0, 5.5 if area > 300 else 3.6
        wall = "granite_rubble" if farm and area < 260 and r(6) < 0.6 else "metal"
        roofmat = "corrugated" if wall == "metal" or r(7) < 0.5 else "pantile"
        colour = (0.42, 0.45, 0.42) if wall == "metal" else (0.7, 0.64, 0.56)
        if wall == "granite_rubble":
            style, pitch, floor = "plain", 38.0, 3.0
    elif kind == "construction":
        # a building site on the map: by now, most likely a finished block of flats or offices
        style, roof, roofmat, floor = "modern", "flat", "flat", 3.1
        levels = (4 + int(r(8) * 2)) if town > 0.5 else (3 if area > 250 else 2)
        wall = "render" if r(9) < 0.7 else "brick"
    elif kind in ("apartments", "office", "commercial", "retail", "hotel", "hospital", "school", "public", "civic", "supermarket", "parking", "university", "college"):
        big = area > 500 or width > 15
        levels = 4 if kind in ("apartments", "office", "hotel", "hospital") else 2
        if town > 0.6 and kind in ("retail", "commercial", "office"):
            levels = 3 + int(r(8) * 2)
        shops = kind in ("retail", "commercial") and town > 0.3
        if kind in ("supermarket", "parking", "school", "hospital") or area > 3200 or (big and town <= 0.55 and kind != "hotel"):
            style, roof, roofmat, floor = "modern", "flat", "flat", 3.3
            wall = "render" if r(9) < 0.6 else ("concrete" if r(9) < 0.8 else "brick")
            shops = False
            if kind in ("school", "supermarket"):
                levels = 1 if kind == "supermarket" else 2
        elif big:
            # a block in town mapped as one outline: in fact a row of older buildings, each with its own front
            style, roof, floor, rise = "town", "skel", 3.1, 2.4 + 1.4 * r(19)
            roofmat = "slate" if r(2) < 0.85 else "pantile"
        else:
            style, roof, floor = "town", ("gable" if r(10) < 0.7 else "hip"), 3.1
    else:
        # houses and the many buildings mapped only as "yes"
        if area > 1400 or width > 22:
            if landuse in ("industrial", "farmyard", "farmland", "meadow"):
                style, levels, roof, pitch, floor, wall, roofmat = "shed", 1, "gable", 14.0, 5.0, "metal", "corrugated"
                colour = (0.42, 0.45, 0.42)
            elif town > 0.55 and area <= 3200:
                style, levels, roof, floor, rise = "town", 3 + int(r(8) * 1.6), "skel", 3.1, 2.4 + 1.4 * r(19)
                roofmat = "slate" if r(2) < 0.85 else "pantile"
            else:
                style, levels, roof, roofmat, floor = "modern", 3 if town > 0.4 else 2, "flat", "flat", 3.3
        elif town > 0.55:
            style, levels, floor = "town", 3 if r(11) < 0.7 else (4 if r(11) < 0.85 else 2), 3.0
            roof = "gable" if r(12) < 0.75 else "hip"
            roofmat = "slate" if r(2) < 0.8 else "pantile"
        else:
            levels = 2 if area > 55 and r(13) < 0.86 else 1
            if kind == "bungalow":
                levels = 1
            roof = "gable" if r(12) < 0.72 else "hip"
            # the old farmhouses and cottages are granite
            if r(14) < (0.3 if town < 0.2 else 0.14):
                wall = "granite_rubble" if r(15) < 0.6 else "granite_coursed"
                colour = (0.74, 0.66, 0.58)
                roofmat = "slate" if r(2) < 0.5 else "pantile"
            elif r(14) > 0.9:
                wall = "roughcast"
    # what the map says outright
    try:
        if "building:levels" in tags:
            levels = max(1, min(24, int(float(str(tags["building:levels"]).split(";")[0]))))
            if levels >= 5 and style in ("house", "town"):
                style, roof, roofmat, floor = "modern", "flat", "flat", 3.0
    except ValueError:
        pass
    rs = tags.get("roof:shape")
    if rs in ("gabled", "hipped", "flat", "pyramidal"):
        roof = {"gabled": "gable", "hipped": "hip", "flat": "flat", "pyramidal": "pyramid"}[rs]
        if roof == "flat":
            roofmat = "flat"
        elif roofmat == "flat":
            roofmat = "slate"
    bm = tags.get("building:material")
    if bm in ("stone", "masonry") and style in ("house", "town", "plain") and r(16) < 0.5:
        wall, colour = "granite_coursed", (0.74, 0.66, 0.58)
    elif bm == "brick":
        wall, colour = "brick", (0.8, 0.8, 0.8)
    elif bm == "concrete":
        wall = "concrete"
    elif bm == "metal":
        wall = "metal"
    elif bm == "wood":
        wall, colour = "wood", (0.6, 0.55, 0.48)
    if landuse == "retail" and style == "town":
        shops = True
    # a pitched roof over a very deep plan would be a mountain: such buildings are roofed round their edge,
    # with a flat top or a valley behind the slopes
    if roof in ("gable", "hip") and width > 13.5 and style != "historic":
        if style in ("house", "town", "plain"):
            roof, rise = "skel", 2.6 + 1.4 * r(19)
        elif width > 20 and style != "shed":
            roof, roofmat = "flat", "flat"
    # and one over an outline that is far from a rectangle follows the outline: hips and valleys
    if roof in ("gable", "hip") and style in ("house", "town", "plain", "historic") and area < 0.8 * (4 * ha * hb) and area > 45:
        roof = "skel"
        if width > 13.5:
            rise = 2.6 + 1.4 * r(19)
    b = Building(
        poly, STYLES.index(style), levels, roof, WALLS.index(wall), ROOFS.index(roofmat), colour, seed,
        floor=floor, pitch=pitch, name=tags.get("name", ""), rise=rise, shops=shops,
    )
    if style in ("house", "town") and roof in ("gable", "hip"):
        b.chimneys = 1 if (r(17) < 0.45 or ha < 4) else 2
        if r(18) < 0.12:
            b.chimneys = 0
    return b


def load_buildings(areas: list[dict], town_of, landuse_of) -> list[Building]:
    out: list[Building] = []
    for a in areas:
        t = a["tags"]
        if "building" not in t:
            continue
        if t.get("location") == "underground" or t.get("layer", "0").startswith("-"):
            continue
        g = a["geom"]
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        for k, p in enumerate(polys):
            if p.is_empty or p.area < 6:
                continue
            p = shapely.simplify(p, 0.15)
            if not p.is_valid:
                p = p.buffer(0)
                if p.geom_type != "Polygon" or p.is_empty:
                    continue
            p = shapely.geometry.polygon.orient(p, 1.0)
            c = p.representative_point()
            seed = (a["id"] * 31 + k) & 0x7FFFFFFF
            b = classify_building(t, p, seed, town_of(c.x, c.y), landuse_of(c.x, c.y))
            if b is not None:
                out.append(b)
    return out


def _linear(c) -> tuple[float, float, float]:
    """'#rrggbb' (as seen on screen) or [r, g, b] linear -> linear RGB."""
    if isinstance(c, str):
        h = c.lstrip("#")
        v = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
        return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)
    return (float(c[0]), float(c[1]), float(c[2]))


def apply_edits(blds: list[Building], edits: list[dict], to_en, town_of, landuse_of) -> dict[str, int]:
    """Corrections and additions made by hand (content/buildings.json, see docs/ADDING_CONTENT.md).

    {"at": [lat, lon], "set": {...}}      change the mapped building standing at that point
    {"at": [lat, lon], "remove": true}    take it away
    {"add": {"outline": [[lat, lon], ...], "building": "house"}, "set": {...}}   a building the map lacks
    `set` may hold: levels, roof (gable, hip, flat, pyramid, skel), wall, roofmat, style (names as in WALLS,
    ROOFS, STYLES), colour ("#rrggbb" or linear [r, g, b]), floor (storey height m), height (eaves height m,
    instead of floor), pitch (degrees), shops (true / false), chimneys, name.
    """
    done = {"changed": 0, "removed": 0, "added": 0, "missed": 0}
    if not edits:
        return done
    tree = shapely.STRtree([b.poly for b in blds])

    def put(b: Building, s: dict) -> None:
        if "levels" in s:
            b.levels = max(1, min(31, int(s["levels"])))
        if "roof" in s and s["roof"] in ("gable", "hip", "flat", "pyramid", "skel"):
            b.roof = s["roof"]
            if b.roof == "flat":
                b.roofmat = ROOFS.index("flat")
            elif b.roofmat == ROOFS.index("flat"):
                b.roofmat = ROOFS.index("slate")
            if b.roof not in ("gable", "hip"):
                b.chimneys = 0
        if s.get("wall") in WALLS:
            b.wall = WALLS.index(s["wall"])
        if s.get("roofmat") in ROOFS:
            b.roofmat = ROOFS.index(s["roofmat"])
        if s.get("style") in STYLES:
            b.style = STYLES.index(s["style"])
        if "colour" in s:
            b.colour = _linear(s["colour"])
        if "floor" in s:
            b.floor = max(2.0, min(14.0, float(s["floor"])))
        if "height" in s:
            b.floor = max(2.0, min(14.7, float(s["height"]) / b.levels))
        if "pitch" in s:
            b.pitch = max(5.0, min(70.0, float(s["pitch"])))
        if "shops" in s:
            b.shops = bool(s["shops"])
        if "chimneys" in s:
            b.chimneys = max(0, min(2, int(s["chimneys"])))
        if "rise" in s:
            b.rise = max(0.0, float(s["rise"]))
        if "name" in s:
            b.name = str(s["name"])

    gone: set[int] = set()
    for k, e in enumerate(edits):
        if "add" in e:
            a = e["add"]
            ring = [to_en(lat, lon) for lat, lon in a["outline"]]
            poly = Polygon(ring)
            if not poly.is_valid:
                poly = poly.buffer(0)
            if poly.is_empty or poly.geom_type != "Polygon" or poly.area < 4:
                done["missed"] += 1
                continue
            poly = shapely.geometry.polygon.orient(poly, 1.0)
            c = poly.representative_point()
            tags = {"building": a.get("building", "yes")}
            b = classify_building(tags, poly, (0x5EED0000 + k * 7919) & 0x7FFFFFFF, town_of(c.x, c.y), landuse_of(c.x, c.y))
            if b is None:
                done["missed"] += 1
                continue
            put(b, e.get("set", {}))
            blds.append(b)
            done["added"] += 1
            continue
        lat, lon = e["at"]
        pt = Point(*to_en(lat, lon))
        hits = [int(i) for i in tree.query(pt) if blds[int(i)].poly.contains(pt) and int(i) not in gone]
        if not hits:
            done["missed"] += 1
            continue
        i = min(hits, key=lambda j: blds[j].poly.area)
        if e.get("remove"):
            gone.add(i)
            done["removed"] += 1
        else:
            put(blds[i], e.get("set", {}))
            done["changed"] += 1
    if gone:
        blds[:] = [b for j, b in enumerate(blds) if j not in gone]
    return done


def infill_buildings(roads: list[Road], blocked: np.ndarray, built: np.ndarray, town_of, target: int) -> list[Building]:
    """Stand houses along the streets of built-up areas where the map has no buildings.

    blocked: 2 m raster of where nothing may be built (existing buildings, roads, water, parks ...);
    built: 2 m raster, 1 where ESA WorldCover maps built-up land. Both are updated as houses go in.
    """
    out: list[Building] = []
    order = sorted(range(len(roads)), key=lambda i: zlib.crc32(str(roads[i].id).encode()))
    for i in order:
        r = roads[i]
        if r.kind not in ("residential", "unclassified", "tertiary", "secondary", "primary", "living_street") or r.bridge or r.s[-1] < 20:
            continue
        pts, s = r.pts, r.s
        d = np.gradient(pts, axis=0)
        d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]
        for side in (1.0, -1.0):
            pos = 4.0 + 6.0 * rnd(r.id, 30 + int(side))
            k = 0
            while pos < s[-1] - 4.0:
                k += 1
                seed = (r.id * 131 + k * 7 + (1 if side > 0 else 0)) & 0x7FFFFFFF
                q = lambda j: rnd(seed, j)  # noqa: E731
                e = float(np.interp(pos, s, pts[:, 0]))
                n = float(np.interp(pos, s, pts[:, 1]))
                tx = float(np.interp(pos, s, d[:, 0]))
                ty = float(np.interp(pos, s, d[:, 1]))
                tl = math.hypot(tx, ty) or 1.0
                tx, ty = tx / tl, ty / tl
                nx, ny = -ty * side, tx * side  # away from the road on this side
                town = town_of(e, n)
                if town > 0.55:
                    front, depth, back, gap = 5.2 + 2.2 * q(1), 8.0 + 3.5 * q(2), 0.6 + 1.6 * q(3), 0.0
                else:
                    front, depth, back, gap = 7.5 + 4.5 * q(1), 6.8 + 3.0 * q(2), 3.0 + 5.5 * q(3), 2.5 + 5.0 * q(4)
                    if q(5) < 0.3:  # a pair of semis, or a long low house
                        front *= 1.5
                off = r.half + max(r.pave) + back
                cx = e + nx * (off + depth / 2)
                cy = n + ny * (off + depth / 2)
                # test the plot on a grid of points
                uu, vv = np.meshgrid(np.linspace(-0.5, 0.5, 5), np.linspace(-0.5, 0.5, 5))
                px = cx + tx * uu * (front + 1.0) + nx * vv * (depth + 1.0)
                py = cy + ty * uu * (front + 1.0) + ny * vv * (depth + 1.0)
                col, row = to_px(px, py)
                free = not nearest(blocked, col, row).any()
                if free and nearest(built, col, row).mean() >= 0.55:
                    hx, hy = front / 2, depth / 2
                    corners = [(cx + tx * a * hx + nx * b * hy, cy + ty * a * hx + ny * b * hy) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                    poly = shapely.geometry.polygon.orient(Polygon(corners), 1.0)
                    tags = {"building": "house"}
                    b = classify_building(tags, poly, seed, town, "residential")
                    if b is not None:
                        b.inferred = True
                        out.append(b)
                        burn_rect(blocked, cx, cy, (tx, ty), (nx, ny), hx + 1.2, hy + 1.2)
                        if len(out) >= target:
                            return out
                    pos += front + gap
                else:
                    pos += 3.0
    return out
