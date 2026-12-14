"""Step 5: roads and buildings.

  1. plan     read the OpenStreetMap roads and buildings, give each its width / storeys / roof /
              materials (town.py), and stand inferred houses where built-up streets have none;
  2. shape    cut the ground to them: a road gets a level bed, a building a level pad
              (.cache/work/height_natural_2m.npy -> height_2m.npy; re-cut the terrain tiles after);
  3. meshes   write the road ribbons and the buildings as 512 m tiles under public/data/.

    build_town.py              all three
    build_town.py --plan       1 and 2 only          (then: build_terrain.py --tiles, build_surface.py, build_canopy.py)
    build_town.py --meshes     3 only, from the plan of an earlier run
    build_town.py --preview    also draw .cache/work/preview_town*.png
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import pickle
import shutil

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString

import town
from common import BASE_RES, ISL_E0, ISL_N1, JTM, MHWS, OUT, RAW, ROOT, WORK, island_shape, island_transform, log
from town import Building, Road, bilinear, nearest, rasterize, to_px

PLAN = WORK / "town.pkl"
T = Transformer.from_crs(4326, 3109, always_xy=True)

# centres of the built-up places: (lat, lon, radius of the dense middle m, radius where it has faded out m)
TOWNS = [
    (49.1845, -2.1065, 650.0, 1300.0),  # St Helier
    (49.1876, -2.1705, 120.0, 260.0),  # St Aubin
    (49.1985, -2.0225, 110.0, 240.0),  # Gorey harbour
]


def plan():
    from rasterio import features
    from rasterio.transform import from_origin
    from rasterio.warp import Resampling, reproject
    import rasterio

    areas = pickle.load(open(WORK / "osm" / "areas.pkl", "rb"))
    lines = pickle.load(open(WORK / "osm" / "lines.pkl", "rb"))
    shape = island_shape()
    land = np.load(WORK / "land_2m.npy").astype(bool)

    # --- land use at 8 m: what kind of place a point is in -------------------------------------
    res8 = 8.0
    shape8 = ((shape[0] - 1) // 4 + 1, (shape[1] - 1) // 4 + 1)
    tf8 = from_origin(ISL_E0 - res8 / 2, ISL_N1 + res8 / 2, res8, res8)
    codes = {"residential": 1, "retail": 2, "commercial": 3, "industrial": 4, "farmyard": 5, "farmland": 6, "meadow": 7}
    lu = np.zeros(shape8, dtype=np.uint8)
    for name, code in sorted(codes.items(), key=lambda kv: -kv[1]):
        gs = [a["geom"] for a in areas if a["tags"].get("landuse") == name]
        if gs:
            features.rasterize(((g, code) for g in gs), out=lu, transform=tf8)
    names = {v: k for k, v in codes.items()}
    centres = [(*T.transform(lon, lat), r0, r1) for lat, lon, r0, r1 in TOWNS]

    with rasterio.open(RAW / "landcover" / "worldcover2021.tif") as src:
        wc = np.zeros(shape, dtype=np.uint8)
        reproject(rasterio.band(src, 1), wc, dst_transform=island_transform(), dst_crs=JTM, resampling=Resampling.nearest)
    built = (wc == 50).astype(np.uint8)
    del wc
    # a street is urban where the map says the land is residential or commercial, where the satellite
    # sees mostly built-up ground for 30 m around, or anywhere in the middle of a town
    from scipy import ndimage as _ndi

    b8 = np.pad(built, ((0, shape8[0] * 4 - shape[0]), (0, shape8[1] * 4 - shape[1])), mode="edge").reshape(shape8[0], 4, shape8[1], 4).mean(axis=(1, 3))
    dense = _ndi.uniform_filter(b8.astype(np.float32), size=7) >= 0.5
    ee = ISL_E0 + np.arange(shape8[1]) * res8
    nn = ISL_N1 - np.arange(shape8[0]) * res8
    middle = np.zeros(shape8, dtype=bool)
    for ce, cn, r0, r1 in centres:
        middle |= np.hypot(ee[None, :] - ce, nn[:, None] - cn) < (r0 + r1) / 2
    urban = (np.isin(lu, [1, 2, 3]) | dense | middle).astype(np.uint8)
    del b8, dense, middle

    def landuse_of(e, n):
        c, r = to_px(e, n)
        return names.get(int(nearest(lu, np.array([c * 0.25]), np.array([r * 0.25]))[0]), "")

    def town_of(e, n):
        t = 0.0
        for ce, cn, r0, r1 in centres:
            d = float(np.hypot(e - ce, n - cn))
            t = max(t, min(1.0, max(0.0, (r1 - d) / (r1 - r0))))
        c, r = to_px(e, n)
        if int(nearest(lu, np.array([c * 0.25]), np.array([r * 0.25]))[0]) in (2, 3):
            t = max(t, 0.7)
        return t

    # --- roads -----------------------------------------------------------------------------------
    roads = town.load_roads(lines, urban, res8)
    natural_path = WORK / "height_natural_2m.npy"
    if not natural_path.exists():
        shutil.copyfile(WORK / "height_2m.npy", natural_path)
    natural = np.load(natural_path)
    town.design_heights(roads, natural)
    stops = town.mark_give_way(roads, lines)
    km = sum(r.s[-1] for r in roads) / 1000
    log(f"roads: {len(roads)} ways, {km:.0f} km, {sum(1 for r in roads if r.urban)} urban, {sum(1 for r in roads if max(r.pave) > 0)} with pavements, {stops} give-way lines, {sum(1 for r in roads if r.bridge)} bridges")

    # --- buildings -------------------------------------------------------------------------------
    blds = town.load_buildings(areas, town_of, landuse_of)
    log(f"buildings mapped: {len(blds)}")
    edits_path = ROOT / "content" / "buildings.json"
    if edits_path.exists():
        import json

        edits = json.loads(edits_path.read_text()).get("edits", [])
        done = town.apply_edits(blds, edits, lambda lat, lon: T.transform(lon, lat), town_of, landuse_of)
        log(f"edits by hand (content/buildings.json): {done}")

    # where houses may be inferred: residential and commercial land with nothing mapped on it
    log("infill: masks")
    blocked = np.ones(shape, dtype=np.uint8)
    allowed = [a["geom"] for a in areas if a["tags"].get("landuse") in ("residential", "retail", "commercial")]
    rasterize(allowed, 0, out=blocked)
    blocked[~land] = 1
    keep_out = []
    for a in areas:
        t = a["tags"]
        if (
            t.get("amenity") in ("parking", "school", "grave_yard", "fuel", "bus_station", "kindergarten", "college", "place_of_worship", "hospital")
            or t.get("leisure") in ("pitch", "park", "playground", "garden", "golf_course", "sports_centre", "stadium", "track", "swimming_pool", "marina")
            or t.get("landuse") in ("cemetery", "grass", "recreation_ground", "allotments", "construction", "forest", "village_green", "religious", "reservoir", "farmyard")
            or t.get("natural") in ("water", "wood", "scrub", "beach", "sand", "bare_rock", "wetland", "heath")
            or "aeroway" in t
            or t.get("man_made") in ("pier", "breakwater", "wastewater_plant", "reservoir_covered")
            or t.get("highway") in ("pedestrian", "footway")
            or t.get("place") == "square"
        ):
            keep_out.append(a["geom"])
    rasterize(keep_out, 1, out=blocked)
    rasterize([b.poly.buffer(2.5, join_style="mitre") for b in blds], 1, out=blocked, all_touched=True)
    road_zone = [LineString(r.pts).buffer(r.half + max(r.pave) + (1.6 if r.prio >= 2 else 0.8), cap_style="flat") for r in roads]
    rasterize(road_zone, 1, out=blocked, all_touched=True)
    strips = [LineString(l["xy"]).buffer(2.0) for l in lines if (l["tags"].get("waterway") or l["tags"].get("railway") or l["tags"].get("barrier")) and len(l["xy"]) >= 2]
    rasterize(strips, 1, out=blocked, all_touched=True)

    mapped = len(blds)
    # the official count of major buildings is about 31 000: do not invent more than would make that up
    inferred = town.infill_buildings(roads, blocked, built, town_of, target=max(0, 30500 - mapped))
    log(f"buildings inferred: {len(inferred)}")
    blds += inferred
    del blocked, built

    # --- shape the ground --------------------------------------------------------------------------
    log("ground: pads")
    H, W = shape
    num = np.zeros(shape, dtype=np.float32)
    den = np.zeros(shape, dtype=np.float32)
    # building pads: level, a little above the middle of the ground they cover
    pads = []
    for b in blds:
        ring = np.asarray(b.poly.exterior.coords)
        seg = np.hypot(*np.diff(ring, axis=0).T)
        s = np.concatenate([[0], np.cumsum(seg)])
        t = np.arange(0, s[-1], 2.0)
        c, r = to_px(np.interp(t, s, ring[:, 0]), np.interp(t, s, ring[:, 1]))
        b.base = float(np.percentile(bilinear(natural, c, r), 55))
        pads.append((b.poly.buffer(1.0, join_style="mitre"), b.base))
    padz = np.full(shape, np.nan, dtype=np.float32)
    features.rasterize(pads, out=padz, transform=island_transform(), all_touched=True)
    from scipy import ndimage

    band, halo = 1024, 8
    for y0 in range(0, H, band):
        a0, a1 = max(0, y0 - halo), min(H, y0 + band + halo)
        blk = padz[a0:a1]
        has = ~np.isnan(blk)
        if not has.any():
            continue
        dist, (iy, ix) = ndimage.distance_transform_edt(~has, return_indices=True)
        w = np.clip(1.0 - (dist * BASE_RES - 0.0) / 4.0, 0.0, 1.0)
        w = (w * w * (3 - 2 * w)).astype(np.float32)
        z = blk[iy, ix]
        lo, hi = y0 - a0, y0 - a0 + min(band, H - y0)
        num[y0 : y0 + (hi - lo)] += (w * z)[lo:hi]
        den[y0 : y0 + (hi - lo)] += w[lo:hi]
    del padz

    log("ground: road beds")
    xs, ys, zs, rf, rb = [], [], [], [], []
    for r in roads:
        if not r.shape or r.bridge:
            continue
        n = max(1, int(np.ceil(r.s[-1] / 2.0)))
        t = np.linspace(0, r.s[-1], n + 1)
        c, rr = to_px(np.interp(t, r.s, r.pts[:, 0]), np.interp(t, r.s, r.pts[:, 1]))
        xs.append(c)
        ys.append(rr)
        zs.append(np.interp(t, r.s, r.z))
        flat = r.half + max(r.pave) + (0.7 if r.prio >= 2 else 0.3)
        rf.append(np.full(n + 1, flat))
        rb.append(np.full(n + 1, 3.0 if r.prio >= 4 else 2.0))
    xs, ys, zs, rf, rb = (np.concatenate(v) for v in (xs, ys, zs, rf, rb))
    reach = np.ceil((rf + rb) / BASE_RES).astype(int)
    cx, cy = np.rint(xs).astype(np.int64), np.rint(ys).astype(np.int64)
    for R in np.unique(reach):
        m = reach == R
        px, py, pz, pf, pb, qx, qy = xs[m], ys[m], zs[m], rf[m], rb[m], cx[m], cy[m]
        for dy in range(-R, R + 1):
            for dx in range(-R, R + 1):
                cc, rr = qx + dx, qy + dy
                d = np.hypot(cc - px, rr - py) * BASE_RES
                w = np.clip(1.0 - (d - pf) / pb, 0.0, 1.0)
                ok = (w > 0) & (cc >= 0) & (cc < W) & (rr >= 0) & (rr < H)
                if not ok.any():
                    continue
                w = (w[ok] ** 2 * (3 - 2 * w[ok])).astype(np.float32)
                np.add.at(num, (rr[ok], cc[ok]), w * pz[ok].astype(np.float32))
                np.add.at(den, (rr[ok], cc[ok]), w)
    log("ground: blend")
    shaped = natural.copy()
    m = (den > 1e-4) & land
    target = num[m] / den[m]
    k = np.clip(den[m], 0.0, 1.0)
    # the shore is left as it is: beds and pads stay above the reach of the tide
    k *= np.clip((natural[m] - (MHWS - 1.0)) / 1.5, 0.0, 1.0)
    # no great earthworks: a bed or a pad never moves the ground by more than this
    shaped[m] = natural[m] + np.clip((target - natural[m]) * k, -2.5, 2.5)
    diff = np.abs(shaped - natural)
    log(f"  cells changed by over 0.1 m: {(diff > 0.1).mean() * 100:.2f}% of the window; largest cut or fill {diff.max():.1f} m; over 2 m: {int((diff > 2).sum())} cells")
    np.save(WORK / "height_2m.npy", shaped)
    del num, den, diff

    # final levels: roads and buildings sit on the shaped ground
    for r in roads:
        if r.bridge:
            continue
        c, rr = to_px(r.pts[:, 0], r.pts[:, 1])
        r.z = bilinear(shaped, c, rr)
    for b in blds:
        c = b.poly.representative_point()
        col, row = to_px(c.x, c.y)
        b.base = float(bilinear(shaped, np.array([col]), np.array([row]))[0])
    with open(PLAN, "wb") as f:
        pickle.dump({"roads": roads, "buildings": blds, "centres": centres}, f, protocol=pickle.HIGHEST_PROTOCOL)
    log(f"plan saved: {len(roads)} roads, {len(blds)} buildings ({mapped} mapped, {len(inferred)} inferred)")
    return roads, blds


def preview(roads: list[Road], blds: list[Building]):
    from PIL import Image, ImageDraw

    def draw(name, lat, lon, span, px):
        ce, cn = T.transform(lon, lat)
        k = px / span
        im = Image.new("RGB", (px, px), (236, 232, 222))
        d = ImageDraw.Draw(im)
        to = lambda e, n: ((e - ce) * k + px / 2, (cn - n) * k + px / 2)  # noqa: E731
        view = shapely.geometry.box(ce - span / 2, cn - span / 2, ce + span / 2, cn + span / 2)
        for r in sorted(roads, key=lambda r: r.prio):
            if not LineString(r.pts).intersects(view):
                continue
            col = {9: (240, 160, 60), 8: (240, 180, 80), 7: (250, 220, 120)}.get(r.prio, (255, 255, 255) if r.prio >= 2 else (200, 180, 150))
            w = max(1, int(round(r.half * 2 * k)))
            if max(r.pave) > 0:
                d.line([to(*p) for p in r.pts], fill=(190, 190, 190), width=w + max(2, int(round(sum(r.pave) * k))))
            d.line([to(*p) for p in r.pts], fill=col, width=w)
        for b in blds:
            if not b.poly.intersects(view):
                continue
            col = (230, 120, 60) if b.inferred else [(120, 120, 130), (90, 90, 110), (70, 110, 150), (140, 130, 100), (120, 190, 170), (150, 90, 90), (150, 150, 150), (80, 80, 80)][b.style]
            d.polygon([to(*p) for p in b.poly.exterior.coords], fill=col, outline=(40, 40, 40))
        im.save(WORK / f"preview_town_{name}.png")

    draw("sthelier", 49.1850, -2.1060, 1600, 1600)
    draw("suburb", 49.1890, -2.0800, 1200, 1200)
    draw("stbrelade", 49.1880, -2.1900, 1600, 1600)
    draw("rural", 49.2290, -2.1650, 1600, 1600)
    log("previews written")


def main():
    args = set(sys.argv[1:])
    if "--meshes" in args:
        d = pickle.load(open(PLAN, "rb"))
        roads, blds = d["roads"], d["buildings"]
    else:
        roads, blds = plan()
    if "--preview" in args:
        preview(roads, blds)
    if "--plan" in args:
        return
    import town_mesh

    town_mesh.write_roads(roads)
    town_mesh.write_buildings(blds)


if __name__ == "__main__":
    main()
