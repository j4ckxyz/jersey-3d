"""Step 4: what the ground is made of.

Two products:
  * a land-cover class for every 2 m cell of the island (pasture, crop, woodland floor, sand,
    rock, road ...) from OpenStreetMap polygons, ESA WorldCover where OSM is silent, and
    Sentinel-2 (vegetation index for fields, what dries out at low water for the shore);
  * the island's true ground colour at 8 m from a cloud-free Sentinel-2 scene - the real
    patchwork of fields - which tints the detailed materials near the viewer and is the
    colour of the land far away.

Classes are written as tiles alongside the height tiles; the colour map is one image.
"""
from __future__ import annotations

import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # run with python -I: the script folder is not on the path

import numpy as np
import rasterio
from rasterio import features
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi
from shapely.geometry import LineString

from common import (
    BASE_RES, ISL_E0, ISL_H, ISL_N1, ISL_TX0, ISL_TX1, ISL_TY0, ISL_TY1, ISL_W, JTM, MAX_LEVEL, MHWS, OUT, RAW, TILE_PX, WORK,
    encode_jrt, island_shape, island_transform, log, write_json,
)

CLASSES = [
    "none", "pasture", "lawn", "meadow", "crop", "soil", "wood", "scrub", "heath", "dune", "marsh", "sand_dry", "sand_wet",
    "shingle", "rock", "cliff", "mud", "paved", "concrete", "urban", "garden", "water", "quarry", "track", "seabed_sand",
    "seabed_rock", "building", "farmyard",
]
C = {name: i for i, name in enumerate(CLASSES)}

ALB_RES = 8.0
ALB_W = int(ISL_W * BASE_RES / ALB_RES)  # 3072
ALB_H = int(ISL_H * BASE_RES / ALB_RES)  # 2560

# ESA WorldCover 2021 -> our classes
WORLDCOVER = {10: "wood", 20: "scrub", 30: "pasture", 40: "crop", 50: "urban", 60: "soil", 70: "none", 80: "water", 90: "marsh", 95: "marsh", 100: "heath"}

# OSM area tags, drawn in this order (later wins). Within a tier, larger polygons first.
AREA_RULES: list[list[tuple[str, str, str]]] = [
    [  # broad land use
        ("landuse", "residential", "garden"), ("landuse", "farmland", "crop"), ("landuse", "meadow", "pasture"),
        ("landuse", "industrial", "concrete"), ("landuse", "commercial", "urban"), ("landuse", "retail", "urban"),
        ("landuse", "farmyard", "farmyard"), ("landuse", "quarry", "quarry"), ("landuse", "construction", "soil"),
        ("landuse", "military", "meadow"), ("landuse", "education", "urban"), ("amenity", "school", "urban"),
        ("amenity", "college", "urban"), ("amenity", "hospital", "urban"), ("amenity", "prison", "urban"),
        ("aeroway", "aerodrome", "lawn"), ("landuse", "religious", "lawn"), ("tourism", "zoo", "lawn"),
        ("tourism", "camp_site", "lawn"), ("leisure", "nature_reserve", "meadow"), ("man_made", "wastewater_plant", "concrete"),
        ("man_made", "water_works", "concrete"), ("power", "plant", "concrete"), ("landuse", "allotments", "soil"),
    ],
    [  # natural cover
        ("natural", "grassland", "meadow"), ("natural", "heath", "heath"), ("natural", "scrub", "scrub"),
        ("natural", "wood", "wood"), ("landuse", "forest", "wood"), ("landuse", "orchard", "pasture"),
        ("landuse", "vineyard", "soil"), ("natural", "wetland", "marsh"), ("natural", "dune", "dune"),
        ("natural", "beach", "sand_dry"), ("natural", "sand", "sand_dry"), ("surface", "sand", "sand_dry"),
        ("natural", "shingle", "shingle"), ("surface", "pebblestone", "shingle"), ("natural", "bare_rock", "rock"),
        ("surface", "rocky", "rock"), ("natural", "scree", "rock"), ("natural", "shoal", "seabed_sand"),
        ("natural", "mud", "mud"),
    ],
    [  # specific, mostly small
        ("landuse", "grass", "lawn"), ("landuse", "village_green", "lawn"), ("landuse", "recreation_ground", "lawn"),
        ("leisure", "recreation_ground", "lawn"), ("leisure", "park", "lawn"), ("leisure", "garden", "lawn"),
        ("leisure", "golf_course", "lawn"), ("golf", "fairway", "lawn"), ("golf", "green", "lawn"), ("golf", "bunker", "sand_dry"),
        ("landuse", "cemetery", "lawn"), ("amenity", "grave_yard", "lawn"), ("leisure", "pitch", "lawn"),
        ("leisure", "playground", "lawn"), ("surface", "grass", "lawn"), ("leisure", "track", "paved"),
        ("amenity", "parking", "paved"), ("aeroway", "apron", "paved"), ("aeroway", "runway", "paved"), ("aeroway", "taxiway", "paved"),
        ("surface", "asphalt", "paved"), ("surface", "paved", "paved"), ("surface", "concrete", "concrete"),
        ("surface", "paving_stones", "concrete"), ("surface", "gravel", "track"), ("surface", "fine_gravel", "track"),
        ("man_made", "pier", "concrete"), ("man_made", "breakwater", "concrete"), ("man_made", "groyne", "concrete"),
        ("leisure", "slipway", "concrete"), ("highway", "pedestrian", "concrete"), ("leisure", "swimming_pool", "concrete"),
        ("amenity", "fuel", "paved"), ("leisure", "marina", "none"),
    ],
    [  # water last
        ("natural", "water", "water"), ("landuse", "reservoir", "water"), ("water", "reservoir", "water"), ("water", "pond", "water"),
    ],
]
TIDAL_WETLANDS = {"tidalflat", "saltmarsh", "reef"}

# road half-widths (m) and class
ROADS = {
    "trunk": (4.0, "paved"), "trunk_link": (3.0, "paved"), "primary": (3.6, "paved"), "secondary": (3.2, "paved"),
    "tertiary": (2.8, "paved"), "unclassified": (2.3, "paved"), "residential": (2.6, "paved"), "living_street": (2.3, "paved"),
    "service": (1.7, "paved"), "raceway": (4.0, "paved"), "pedestrian": (2.5, "concrete"), "track": (1.4, "track"),
    "cycleway": (1.2, "paved"), "footway": (0.9, "track"), "path": (0.7, "track"), "bridleway": (1.0, "track"), "steps": (0.9, "concrete"),
}
PAVED_SURFACES = {"asphalt", "paved", "concrete", "paving_stones", "sett", "cobblestone", "concrete:plates"}


def warp_to(src_path, shape, transform, resampling, dtype=np.float32, band=1):
    with rasterio.open(src_path) as src:
        out = np.zeros(shape, dtype=dtype)
        reproject(rasterio.band(src, band), out, dst_transform=transform, dst_crs=JTM, resampling=resampling)
    return out


def s2_bands(scene, shape, transform, bands=("B02", "B03", "B04", "B08")):
    return {b: warp_to(RAW / "s2" / scene / f"{b}.tif", shape, transform, Resampling.cubic) * 1e-4 for b in bands}


def up4(a, shape):
    """Nearest up-sampling of an 8 m lattice raster to the 2 m lattice."""
    r = np.repeat(np.repeat(a, 4, axis=0), 4, axis=1)
    # lattice alignment: sample i of the 8 m lattice sits at sample 4 i of the 2 m lattice; centre the block on it
    r = r[2 : 2 + shape[0], 2 : 2 + shape[1]]
    if r.shape != shape:
        r = np.pad(r, ((0, shape[0] - r.shape[0]), (0, shape[1] - r.shape[1])), mode="edge")
    return r


def rasterize_into(cls, geoms, value, transform, all_touched=False):
    if not geoms:
        return
    m = features.rasterize(((g, 1) for g in geoms), out_shape=cls.shape, transform=transform, fill=0, dtype=np.uint8, all_touched=all_touched)
    cls[m.astype(bool)] = value


def main():
    shape = island_shape()
    tf = island_transform()
    with open(WORK / "osm" / "areas.pkl", "rb") as f:
        areas = pickle.load(f)
    with open(WORK / "osm" / "lines.pkl", "rb") as f:
        lines = pickle.load(f)
    land = np.load(WORK / "land_2m.npy")
    height = np.load(WORK / "height_2m.npy", mmap_mode="r")

    # --- Sentinel-2 on an 8 m lattice aligned with the 2 m lattice -------------------------------
    lshape = (ISL_H // 4 + 1, ISL_W // 4 + 1)
    ltf = from_origin(ISL_E0 - 4.0, ISL_N1 + 4.0, 8.0, 8.0)
    log("Sentinel-2 -> 8 m lattice", lshape)
    su = s2_bands("summer", lshape, ltf)
    lo = s2_bands("lowtide", lshape, ltf)
    ndvi = (su["B08"] - su["B04"]) / np.maximum(su["B08"] + su["B04"], 1e-4)
    bright = (su["B02"] + su["B03"] + su["B04"]) / 3

    def exposed(b):
        ndwi = (b["B03"] - b["B08"]) / np.maximum(b["B03"] + b["B08"], 1e-4)
        return (ndwi < 0.12) & (b["B08"] > 0.045)

    exp_su = exposed(su)
    exp_lo = exposed(lo)
    bright_lo = (lo["B02"] + lo["B03"] + lo["B04"]) / 3

    # --- base: WorldCover ---------------------------------------------------------------------
    log("WorldCover base")
    wc = warp_to(RAW / "landcover" / "worldcover2021.tif", shape, tf, Resampling.nearest, dtype=np.uint8)
    cls = np.zeros(shape, np.uint8)
    for code, name in WORLDCOVER.items():
        cls[wc == code] = C[name]
    wc_built = wc == 50
    del wc
    cls[cls == C["water"]] = C["pasture"]  # inland water comes from OSM polygons only
    cls[cls == C["none"]] = C["pasture"]

    # --- OSM polygons -------------------------------------------------------------------------
    log("OSM areas")
    for tier in AREA_RULES:
        todo = []
        for a in areas:
            t = a["tags"]
            for k, v, name in tier:
                if t.get(k) == v:
                    if k == "natural" and v == "wetland" and t.get("wetland") in TIDAL_WETLANDS:
                        name = "sand_wet"
                    if name != "none":
                        todo.append((a["geom"].area, a["geom"], C[name]))
                    break
        todo.sort(key=lambda x: -x[0])
        by_val: dict[int, list] = {}
        # keep the big-to-small order but batch runs of equal value
        run_val, run = None, []
        for _, g, val in todo:
            if val != run_val and run:
                rasterize_into(cls, run, run_val, tf)
                run = []
            run_val = val
            run.append(g)
        if run:
            rasterize_into(cls, run, run_val, tf)
        del by_val
        log("  tier done", len(todo))

    # --- fields: split by what was growing in the scene ---------------------------------------
    nd2 = up4(ndvi, shape)
    br2 = up4(bright, shape)
    field = (cls == C["crop"]) | (cls == C["soil"])
    cls[field & (nd2 < 0.32)] = C["soil"]
    cls[field & (nd2 >= 0.32)] = C["crop"]
    grassy = (cls == C["pasture"]) | (cls == C["meadow"])
    cls[grassy & (nd2 < 0.25) & (br2 > 0.07)] = C["soil"]
    del field, grassy

    # --- coast: everything outside the high-water line ----------------------------------------
    log("shore")
    sea = ~land
    osm_shore = np.isin(cls, [C["sand_dry"], C["sand_wet"], C["shingle"], C["rock"], C["concrete"], C["mud"], C["seabed_sand"]])
    shore = sea & ~osm_shore
    tidal = (RAW / "s2" / "tide" / "manifest.json").exists()
    if tidal:
        # what the shore looked like, averaged over the low-water scenes in which each point lay dry
        from build_intertidal import exposed_colour

        rgbn, seen = exposed_colour(lshape, ltf, "isl8")
        dries = up4(seen > 0, shape)
        b_lo = up4(rgbn[..., :3].mean(axis=-1), shape)
        del rgbn, seen
    else:
        dries = up4(exp_su, shape) | up4(exp_lo, shape)
        b_lo = up4(bright_lo, shape)
    cls[shore & dries & (b_lo >= 0.105)] = C["sand_wet"]
    cls[shore & dries & (b_lo < 0.105)] = C["rock"]
    # never seen dry: sea bed. It cannot be told from space what lies under deeper water (dark
    # is as likely depth as rock), so it is sand except for a weed-covered skirt around the
    # rocks that do dry out.
    under = shore & ~dries
    cls[under] = C["seabed_sand"]
    hh = np.asarray(height)
    rock_dist = ndi.distance_transform_edt(cls != C["rock"]) * BASE_RES
    cls[under & (b_lo < 0.045) & (rock_dist < 90.0)] = C["seabed_rock"]
    del rock_dist
    # sand: dry above the spring high-water mark, wet below
    sand = (cls == C["sand_dry"]) | (cls == C["sand_wet"])
    cls[sand & sea] = C["sand_wet"]
    cls[sand & land & (hh > MHWS + 0.2)] = C["sand_dry"]
    del shore, under, sand, b_lo, osm_shore, dries

    # --- cliffs: steep ground ------------------------------------------------------------------
    log("slopes")
    gy, gx = np.gradient(hh, BASE_RES)
    steep = np.hypot(gx, gy)
    del gx, gy
    soft = np.isin(cls, [C["pasture"], C["meadow"], C["scrub"], C["heath"], C["crop"], C["soil"], C["lawn"], C["garden"], C["wood"], C["rock"], C["sand_dry"]])
    cls[soft & land & (steep > 0.78)] = C["cliff"]
    cliffs = [LineString(l["xy"]).buffer(7.0) for l in lines if l["tags"].get("natural") == "cliff" and len(l["xy"]) >= 2]
    rasterize_into(cls, cliffs, C["cliff"], tf)
    del steep, soft

    # --- roads, paths, buildings ---------------------------------------------------------------
    log("roads and buildings")
    by_class: dict[int, list] = {}
    plan_path = WORK / "town.pkl"
    if plan_path.exists():
        # as planned by build_town.py: the same widths as the road meshes, and the inferred houses too
        import pickle as _pickle

        import town  # noqa: F401  (the plan is pickled dataclasses of this module)

        plan = _pickle.load(open(plan_path, "rb"))
        surface_class = {"asphalt": "paved", "concrete": "concrete", "paving": "concrete", "setts": "concrete", "gravel": "track", "dirt": "track", "deck": "concrete"}
        for r in plan["roads"]:
            if r.bridge:
                continue
            line = LineString(r.pts)
            if max(r.pave) > 0:
                by_class.setdefault(C["concrete"], []).append(line.buffer(r.half + max(r.pave), cap_style="flat", join_style="round"))
            elif r.urban and r.kind in ("pedestrian", "footway", "living_street") and r.surface in ("paving", "setts", "concrete"):
                # a paved street in town is paved from wall to wall, not just along its middle
                by_class.setdefault(C["concrete"], []).append(line.buffer(r.half + 3.0, cap_style="flat", join_style="round"))
            name = surface_class.get(r.surface, "paved")
            if r.kind in ("footway", "path", "bridleway") and name == "paved":
                name = "track"
            # A country lane is drawn by its mesh alone, within the distance at which this map is used at all.
            # Painting it here too would show as blobs of tarmac beyond its edge (the cells are 2 m, and the
            # shader lets their borders wander): what belongs beside a lane is the verge that is already there.
            if name == "paved" and not (r.urban or max(r.pave) > 0):
                continue
            by_class.setdefault(C[name], []).append(line.buffer(r.half + 0.2, cap_style="flat", join_style="round"))
        # buildings are meshes: what shows at the foot of their walls is whatever ground they stand in
        builds = []
        # ... which, where they stand close together, is yards, car parks and paving rather than gardens
        bm = np.zeros(shape, np.uint8)
        rasterize_into(bm, [b.poly for b in plan["buildings"]], 1, tf)
        dens = ndi.uniform_filter(bm.astype(np.float32), size=31)  # the share of ground built on, within 30 m
        yard = (cls == C["garden"]) & (dens >= 0.3)
        cls[yard] = C["urban"]
        log(f"  yards in built-up blocks: {yard.sum() * BASE_RES * BASE_RES / 1e6:.2f} km2")
        del bm, dens, yard
        # and in the middle of a town the satellite's "built-up" is to be believed over the map's "residential"
        for ce, cn, r0, r1 in plan.get("centres", []):
            rr = r0 + 0.55 * (r1 - r0)
            c0, c1 = int((ce - rr - ISL_E0) / BASE_RES), int((ce + rr - ISL_E0) / BASE_RES) + 1
            q0, q1 = int((ISL_N1 - cn - rr) / BASE_RES), int((ISL_N1 - cn + rr) / BASE_RES) + 1
            c0, q0 = max(c0, 0), max(q0, 0)
            ee = ISL_E0 + np.arange(c0, min(c1, shape[1])) * BASE_RES
            nn = ISL_N1 - np.arange(q0, min(q1, shape[0])) * BASE_RES
            win = cls[q0:q1, c0:c1]
            sel = (win == C["garden"]) & wc_built[q0:q1, c0:c1] & (np.hypot(ee[None, :] - ce, nn[:, None] - cn) < rr)
            win[sel] = C["urban"]
            log(f"  town yards: {sel.sum() * BASE_RES * BASE_RES / 1e6:.2f} km2")
    else:
        for l in lines:
            t = l["tags"]
            hw = t.get("highway")
            if hw not in ROADS or len(l["xy"]) < 2 or t.get("tunnel") == "yes":
                continue
            half, name = ROADS[hw]
            try:
                if "width" in t:
                    half = max(0.6, min(8.0, float(str(t["width"]).split()[0]) / 2))
            except ValueError:
                pass
            surf = t.get("surface")
            if surf in PAVED_SURFACES and name == "track":
                name = "paved" if surf == "asphalt" else "concrete"
            elif surf in ("unpaved", "ground", "dirt", "gravel", "grass", "compacted", "fine_gravel", "earth", "sand") and name == "paved" and hw in ("service", "track", "unclassified"):
                name = "track"
            by_class.setdefault(C[name], []).append(LineString(l["xy"]).buffer(half, cap_style="flat", join_style="round"))
        builds = [a["geom"] for a in areas if "building" in a["tags"]]
    for val in (C["track"], C["concrete"], C["paved"]):
        rasterize_into(cls, by_class.get(val, []), val, tf, all_touched=val != C["concrete"])
    rasterize_into(cls, builds, C["building"], tf, all_touched=True)
    # piers and breakwaters drawn as lines
    piers = [LineString(l["xy"]).buffer(3.0) for l in lines if l["tags"].get("man_made") in ("pier", "breakwater", "groyne") and len(l["xy"]) >= 2 and not l["closed"]]
    rasterize_into(cls, piers, C["concrete"], tf)

    del wc_built
    np.save(WORK / "class_2m.npy", cls)
    u, n = np.unique(cls[land], return_counts=True)
    stats = {CLASSES[k]: round(float(v) * BASE_RES * BASE_RES / 1e6, 2) for k, v in zip(u, n)}
    log("land cover km2:", dict(sorted(stats.items(), key=lambda kv: -kv[1])))

    # --- class tiles ---------------------------------------------------------------------------
    import shutil

    shutil.rmtree(OUT / "surface" / "c", ignore_errors=True)  # generated: drop tiles of earlier runs
    total = 0
    index = {}
    lvl = cls
    for level in range(MAX_LEVEL, 3, -1):
        stride = 2 ** (MAX_LEVEL - level)
        x0, x1 = ISL_TX0 // stride, ISL_TX1 // stride
        y0, y1 = ISL_TY0 // stride, ISL_TY1 // stride
        tiles = []
        for ty in range(y0, y1):
            for tx in range(x0, x1):
                py, px = (ty - y0) * TILE_PX, (tx - x0) * TILE_PX
                block = lvl[py : py + TILE_PX + 1, px : px + TILE_PX + 1]
                if block.min() == block.max() and block[0, 0] == C["seabed_sand"]:
                    continue  # open sea
                path = OUT / "surface" / "c" / str(level) / f"{tx}_{ty}.jrt"
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(encode_jrt(np.ascontiguousarray(block)))
                total += path.stat().st_size
                tiles.append([tx, ty])
        index[str(level)] = tiles
        log(f"class level {level}: {len(tiles)} tiles")
        lvl = lvl[::2, ::2]
    log(f"class tiles {total / 1e6:.1f} MB")

    # --- ground colour -------------------------------------------------------------------------
    log("ground colour", (ALB_H, ALB_W))
    atf = from_origin(ISL_E0, ISL_N1, ALB_RES, ALB_RES)
    rgb_su = np.dstack([warp_to(RAW / "s2" / "summer" / f"{b}.tif", (ALB_H, ALB_W), atf, Resampling.cubic) * 1e-4 for b in ("B04", "B03", "B02")])
    rgb_lo = np.dstack([warp_to(RAW / "s2" / "lowtide" / f"{b}.tif", (ALB_H, ALB_W), atf, Resampling.cubic) * 1e-4 for b in ("B04", "B03", "B02")])
    n8_su = warp_to(RAW / "s2" / "summer" / "B08.tif", (ALB_H, ALB_W), atf, Resampling.cubic) * 1e-4
    n8_lo = warp_to(RAW / "s2" / "lowtide" / "B08.tif", (ALB_H, ALB_W), atf, Resampling.cubic) * 1e-4
    land8 = features.rasterize(_land_shapes(), out_shape=(ALB_H, ALB_W), transform=atf, fill=0, dtype=np.uint8).astype(bool)
    ex_su = ((rgb_su[..., 1] - n8_su) / np.maximum(rgb_su[..., 1] + n8_su, 1e-4) < 0.12) & (n8_su > 0.045)
    ex_lo = ((rgb_lo[..., 1] - n8_lo) / np.maximum(rgb_lo[..., 1] + n8_lo, 1e-4) < 0.12) & (n8_lo > 0.045)
    # the pixels along each scene's waterline are part water: do not trust their colour
    ex_su = ndi.binary_erosion(ex_su, iterations=2)
    ex_lo = ndi.binary_erosion(ex_lo, iterations=2)
    cls8 = cls[2::4, 2::4][:ALB_H, :ALB_W]
    alb = np.zeros((ALB_H, ALB_W, 3), np.float32)
    if tidal:
        from build_intertidal import exposed_colour

        rgbn, seen = exposed_colour((ALB_H, ALB_W), atf, "alb8")
        use_lo = ~land8 & (seen > 0)
        alb[use_lo] = rgbn[..., :3][use_lo]
        use_su = land8
        del rgbn, seen
    else:
        use_lo = ~land8 & ex_lo
        alb[use_lo] = rgb_lo[use_lo]
        use_su = land8 | (~land8 & ex_su & ~ex_lo)
    alb[use_su] = rgb_su[use_su]
    # Sea bed that never dried in either scene: carry the colour of the nearest shore outwards
    # and let it settle, over a few hundred metres, to plain wet sand (or dark weed on the rock
    # skirts), so that no line shows through shallow water where the imagery ends.
    known = use_lo | use_su
    dist, idx = ndi.distance_transform_edt(~known, return_indices=True)
    near = alb[idx[0], idx[1]]
    sand = np.array([0.215, 0.195, 0.150], np.float32)
    weed = np.array([0.050, 0.056, 0.040], np.float32)
    rocky = ndi.gaussian_filter((cls8 == C["seabed_rock"]).astype(np.float32), 2.5)[..., None]
    bed = sand * (1 - rocky) + weed * rocky
    w = np.exp(-(dist * ALB_RES) / 140.0)[..., None].astype(np.float32)
    alb = np.where(known[..., None], alb, near * w + bed * (1 - w))
    alb = np.clip(alb, 0.004, 1.0)
    srgb = np.where(alb <= 0.0031308, alb * 12.92, 1.055 * np.power(alb, 1 / 2.4) - 0.055)
    from PIL import Image

    img = Image.fromarray(np.clip(np.rint(srgb * 255), 0, 255).astype(np.uint8))
    (OUT / "surface").mkdir(parents=True, exist_ok=True)
    img.save(OUT / "surface" / "albedo.webp", quality=92, method=6)
    log("albedo.webp", f"{(OUT / 'surface' / 'albedo.webp').stat().st_size / 1e6:.2f} MB")
    if "--preview" in sys.argv:
        img.save(WORK / "preview_albedo.png")
        # class preview with arbitrary colours
        rng = np.random.default_rng(3)
        pal = (rng.random((len(CLASSES), 3)) * 200 + 30).astype(np.uint8)
        pal[C["pasture"]] = (110, 160, 70); pal[C["lawn"]] = (140, 200, 90); pal[C["crop"]] = (90, 140, 50); pal[C["soil"]] = (150, 110, 80)
        pal[C["wood"]] = (30, 80, 30); pal[C["scrub"]] = (70, 100, 50); pal[C["heath"]] = (120, 90, 110); pal[C["sand_dry"]] = (240, 225, 170)
        pal[C["sand_wet"]] = (200, 180, 130); pal[C["rock"]] = (90, 80, 75); pal[C["cliff"]] = (60, 55, 50); pal[C["paved"]] = (50, 50, 55)
        pal[C["building"]] = (200, 60, 60); pal[C["garden"]] = (170, 190, 120); pal[C["seabed_sand"]] = (120, 170, 190); pal[C["seabed_rock"]] = (40, 70, 100)
        pal[C["water"]] = (60, 110, 220); pal[C["concrete"]] = (170, 170, 170); pal[C["urban"]] = (150, 140, 150); pal[C["track"]] = (190, 160, 120)
        Image.fromarray(pal[cls[::4, ::4]]).save(WORK / "preview_class.png")

    # mean colour per class (handy defaults for the client)
    means = {}
    for name, i in C.items():
        m = cls8 == i
        if m.sum() > 50:
            means[name] = [round(float(x), 4) for x in alb[m].mean(axis=0)]
    write_json(
        OUT / "surface" / "meta.json",
        {
            "classes": CLASSES,
            "classTiles": index,
            "classMean": means,
            "albedo": {"file": "albedo.webp", "e0": ISL_E0, "n1": ISL_N1, "metresPerPixel": ALB_RES, "width": ALB_W, "height": ALB_H},
            "credit": "Contains modified Copernicus Sentinel data 2025-2026; ESA WorldCover 2021; OpenStreetMap contributors",
        },
    )


def _land_shapes():
    from build_terrain import load_land_polygons

    return [(p, 1) for p in load_land_polygons()]


if __name__ == "__main__":
    main()
