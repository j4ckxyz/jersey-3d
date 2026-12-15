# Data sources and licences

Everything the model is built from is open data. This page lists each source, what it is used
for, and the attribution its licence asks for. The same credits are shown in the app.

| What | Source | Licence | Used for |
| --- | --- | --- | --- |
| Roads, building outlines, coastline, land use, place names | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via the [Geofabrik](https://download.geofabrik.de/europe/guernsey-jersey.html) extract | ODbL 1.0 | road ribbons, buildings, the high-water line, land-cover polygons, the landmark catalogue |
| Land elevation | GEDTM30, OpenGeoHub Foundation (30 m bare-earth model), served by OpenTopography | CC BY 4.0 | the height of the land |
| Sea bed | EMODnet Digital Bathymetry (DTM), EMODnet Bathymetry Consortium | CC BY 4.0 | depths below the lowest tide. Not to be used for navigation |
| Satellite imagery | Copernicus Sentinel-2 L2A (ESA), via the Earth Search STAC on AWS | free and open ([Copernicus terms](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice)) | ground colour (10 m), crop / bare-soil split of fields, and the heights of the shore from some thirty passes at known states of the tide. *Contains modified Copernicus Sentinel data 2024 - 2026* |
| Land cover | ESA WorldCover 2021 v200 | CC BY 4.0 | land cover where OpenStreetMap is silent; where houses are inferred. *© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium* |
| Tree canopy height | Meta and World Resources Institute, High Resolution Canopy Height Maps v2 | CC BY 4.0 | where trees stand and how tall they are |
| Tidal harmonic constants | TICON-4 (St Helier), [doi:10.17882/109129](https://doi.org/10.17882/109129) | CC BY 4.0 | the tide |
| Tidal levels (MHWS and so on) | Ports of Jersey tide tables / handbook | facts | datum offsets |
| Surface textures | [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) | CC0 | the material library and leaf scans |
| Ephemerides | Meeus, *Astronomical Algorithms* (formulae) | — | positions and phases of sun and moon. The star field turns with the sky but is generated, not a catalogue |
| Landmark facts (names, positions, dimensions) | OpenStreetMap, Wikidata (CC0), published references cited per entry in `research/landmarks/landmarks.json` | ODbL / CC0 / facts | the list of places |

## Looked at, deliberately not used

These were examined while planning (see `research/`) and would improve the model, but their
licences do not allow redistribution in a public repository, so nothing derived from them is
in the data:

* Government of Jersey LiDAR (1 m), aerial photography, building footprints, field boundaries and
  the tree register on its ArcGIS services (no open licence published);
* Esri World Imagery, Google imagery, IGN SPOT / Pléiades mosaics (proprietary);
* GlobalBuildingAtlas (CC BY-NC);
* Copernicus GLO-30 is fetched for comparison only; GEDTM30 is what is used.

If you hold a licence for any of these, the pipeline is laid out so that a better height model or
orthophoto replaces the open one in a single step (`pipeline/build_terrain.py`,
`pipeline/build_surface.py`).

## What is measured and what is inferred

* Measured: positions of mapped roads, buildings and the coast; land heights at 30 m; shore heights
  between the tides; canopy heights; ground colour at 10 m; the tide; sun, moon and stars.
* Inferred by rule and marked as such in the data: houses along built-up streets that the map lacks
  (they can be hidden), road widths, storeys, roof shapes, wall and roof materials, tree species,
  and the positions of street lamps (stood along streets mapped as lit, or in built-up areas).
* Generated: facades (windows, doors, shop fronts), the rooms seen through windows, tree shapes,
  close-up surface detail.
