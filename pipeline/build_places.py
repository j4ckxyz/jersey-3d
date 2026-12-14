"""Step 8: the list of places to visit (data/places.json) from the landmark catalogue.

research/landmarks/landmarks.json holds the researched catalogue (coordinates cross-checked
against OpenStreetMap, Wikidata and the Jersey Historic Environment Record). The app only needs
a name, a group and a position; where to stand is worked out on arrival.

Usage:  python -I pipeline/build_places.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import OUT, ROOT, log, write_json  # noqa: E402

GROUPS = [
    ("Castles and forts", ("castle", "fort")),
    ("Lighthouses", ("lighthouse", "navigation light", "beacon")),
    ("Towers", ("tower", "daymark", "folly")),
    ("Occupation sites", ("wwii", "bunker", "battery", "occupation", "tunnel")),
    ("Prehistoric sites", ("prehistoric", "dolmen", "neolithic", "menhir")),
    ("Churches", ("church", "chapel", "abbey", "priory")),
    ("Harbours", ("harbour", "marina", "pier", "breakwater", "ferry", "slipway")),
    ("Bays and headlands", ("bay", "beach", "headland", "cliff", "point", "islet", "reef", "valley", "dune", "common")),
    ("Town and villages", ("town", "village", "square", "government", "museum", "hotel", "market", "barracks", "theatre", "library", "hospital", "school", "court", "statue", "monument", "roof", "street", "parade", "station", "airport", "stadium", "shopping")),
    ("Parks, manors and countryside", ("manor", "park", "garden", "golf", "reservoir", "zoo", "farm", "mill", "wood", "racecourse", "house")),
]
ORDER = {name: i for i, (name, _) in enumerate(GROUPS)}


def group_of(category: str) -> str:
    c = category.lower()
    for name, keys in GROUPS:
        if any(k in c for k in keys):
            return name
    return "Other places"


def main():
    src = ROOT / "research" / "landmarks" / "landmarks.json"
    items = json.loads(src.read_text())
    if isinstance(items, dict):
        items = items.get("landmarks", [])
    places = []
    for it in items:
        try:
            lat, lon = float(it["lat"]), float(it["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (49.1 < lat < 49.35 and -2.3 < lon < -1.9):
            continue
        cat = str(it.get("category") or "")
        p = {"id": str(it["id"]), "name": str(it["name"]), "group": group_of(cat), "lat": round(lat, 6), "lon": round(lon, 6)}
        parish = it.get("parish")
        if parish:
            p["note"] = str(parish)
        places.append(p)
    # places added by hand (content/places.json): {"name", "group", "lat", "lon", optional "note", "id", "view"}
    extra_path = ROOT / "content" / "places.json"
    if extra_path.exists():
        for k, it in enumerate(json.loads(extra_path.read_text())):
            p = {"id": str(it.get("id") or f"extra-{k}"), "name": str(it["name"]), "group": str(it.get("group") or "Other places"), "lat": round(float(it["lat"]), 6), "lon": round(float(it["lon"]), 6)}
            for key in ("note", "view"):
                if key in it:
                    p[key] = it[key]
            places = [q for q in places if q["id"] != p["id"]]
            places.append(p)
    places.sort(key=lambda p: (ORDER.get(p["group"], 99), p["name"]))
    write_json(OUT / "places.json", places)
    counts: dict[str, int] = {}
    for p in places:
        counts[p["group"]] = counts.get(p["group"], 0) + 1
    log(f"{len(places)} places", counts)


if __name__ == "__main__":
    main()
