"""Step 2: read the OpenStreetMap extract once and store Jersey's features, re-projected to
Jersey Transverse Mercator, as simple pickled layers for the later steps."""
from __future__ import annotations

import pickle
from collections import Counter

import numpy as np
import osmium
import shapely
from pyproj import Transformer
from shapely import wkb as shp_wkb
from shapely.geometry import LineString
from shapely.ops import transform as shp_transform

from common import BBOX_LAT, BBOX_LON, RAW, WORK, log

T = Transformer.from_crs(4326, 3109, always_xy=True)

AREA_KEYS = (
    "building", "landuse", "natural", "leisure", "amenity", "water", "man_made", "place", "tourism", "aeroway",
    "waterway", "historic", "military", "golf", "sport", "power", "wetland", "tidal", "surface", "barrier", "shop", "public_transport",
)
LINE_KEYS = ("highway", "barrier", "waterway", "natural", "man_made", "railway", "power", "aeroway", "route", "leisure", "historic", "tunnel", "bridge")
POINT_KEYS = ("natural", "place", "amenity", "tourism", "man_made", "historic", "highway", "barrier", "power", "leisure", "seamark:type", "shop", "emergency", "aeroway", "military")


def in_bbox(lon, lat):
    return BBOX_LON[0] <= lon <= BBOX_LON[1] and BBOX_LAT[0] <= lat <= BBOX_LAT[1]


def to_jtm(geom):
    return shp_transform(lambda x, y, z=None: T.transform(x, y), geom)


class Handler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.points = []
        self.lines = []
        self.areas = []
        self.wkbf = osmium.geom.WKBFactory()
        self.bad = 0

    def node(self, n):
        if not n.tags or not n.location.valid():
            return
        if not in_bbox(n.location.lon, n.location.lat):
            return
        tags = dict(n.tags)
        if not any(k in tags for k in POINT_KEYS):
            return
        x, y = T.transform(n.location.lon, n.location.lat)
        self.points.append({"id": n.id, "tags": tags, "xy": (x, y)})

    def way(self, w):
        if not w.tags:
            return
        tags = dict(w.tags)
        if not any(k in tags for k in LINE_KEYS):
            return
        try:
            pts = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except osmium.InvalidLocationError:
            self.bad += 1
            return
        if len(pts) < 2 or not any(in_bbox(*p) for p in pts):
            return
        xs, ys = T.transform([p[0] for p in pts], [p[1] for p in pts])
        self.lines.append({"id": w.id, "tags": tags, "xy": np.column_stack([xs, ys]), "closed": w.is_closed(), "nodes": [nd.ref for nd in w.nodes]})

    def area(self, a):
        tags = dict(a.tags)
        if not any(k in tags for k in AREA_KEYS):
            return
        try:
            g = shp_wkb.loads(self.wkbf.create_multipolygon(a), hex=True)
        except Exception:
            self.bad += 1
            return
        c = g.representative_point()
        if not in_bbox(c.x, c.y):
            return
        g = to_jtm(g)
        if not g.is_valid:
            g = shapely.make_valid(g)
        self.areas.append({"id": a.orig_id(), "from_way": a.from_way(), "tags": tags, "geom": g})


def main():
    h = Handler()
    src = RAW / "osm" / "guernsey-jersey.osm.pbf"
    log("parsing", src.name)
    h.apply_file(str(src), locations=True, idx="flex_mem")
    out = WORK / "osm"
    out.mkdir(parents=True, exist_ok=True)
    for name in ("points", "lines", "areas"):
        with open(out / f"{name}.pkl", "wb") as f:
            pickle.dump(getattr(h, name), f, protocol=pickle.HIGHEST_PROTOCOL)
    log(f"points {len(h.points)}  lines {len(h.lines)}  areas {len(h.areas)}  bad {h.bad}")

    def top(items, key, n=40):
        c = Counter(i["tags"].get(key) for i in items if key in i["tags"])
        return ", ".join(f"{k}:{v}" for k, v in c.most_common(n))

    for key in ("highway", "barrier", "waterway", "natural", "man_made", "power", "leisure"):
        log(f"lines[{key}]", top(h.lines, key))
    for key in ("building", "landuse", "natural", "leisure", "amenity", "water", "man_made", "place", "surface", "wetland"):
        log(f"areas[{key}]", top(h.areas, key))
    for key in ("natural", "place", "man_made", "historic", "tourism", "highway", "barrier", "power"):
        log(f"points[{key}]", top(h.points, key, 25))


if __name__ == "__main__":
    main()
