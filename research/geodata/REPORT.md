# Jersey open geodata: what exists and what we can publish

Checked 2026-12-14. Area of interest: lon -2.30 to -1.95, lat 49.13 to 49.32.

## Recommendation

| Layer | Use | Licence | Limitation |
|---|---|---|---|
| Building footprints | OpenStreetMap (Geofabrik extract) | ODbL | Only about 39% of official "major buildings" have an OSM footprint |
| Building heights | OSM `height` / `building:levels` where tagged, otherwise rules by type, size and area | ODbL (OSM part) | **No open measured heights found.** Only 3 buildings have `height`, 535 have levels |
| Roads | OpenStreetMap | ODbL | Widths almost absent (34 of 8,714 ways), so assign by class |
| Tree positions and heights | Meta/WRI canopy height v2, masked to land, plus OSM `natural=tree` | CC BY 4.0 / ODbL | Model estimate from 2015-2019 imagery, partly leaf-off; noise over sea |
| Land cover | OSM polygons first, ESA WorldCover 2021 to fill gaps | ODbL / CC BY 4.0 | OSM covers 73% of land; WorldCover is 10 m |
| Hedges, walls, field boundaries | OSM `barrier=*`, edges of OSM field polygons, hedgerow trees from canopy | ODbL / CC BY 4.0 | OSM has only 68 km hedge and 21 km wall mapped |

**Worth doing first:** ask the Government of Jersey for permission to publish meshes derived from its footprints, LiDAR, tree crowns and boundary survey. Those layers would fix the three weak spots above (buildings, heights, field boundaries), and none is openly licensed today.

### Publishing obligations
- **ODbL (OSM, Overture buildings/roads):** credit "© OpenStreetMap contributors". Data files extracted or adapted from OSM that go in the repo must stay under ODbL.
- **CC BY 4.0 (Meta/WRI, WorldCover, Impact Observatory):** credit the producers and say what was changed.
- **Do not commit:** anything from `downloads/gba/` (CC BY-NC 4.0 covers part of it), or anything derived from the government or MapMan layers listed below.

## A. OpenStreetMap

| Item | Value |
|---|---|
| Page | https://download.geofabrik.de/europe/guernsey-jersey.html |
| File | https://download.geofabrik.de/europe/guernsey-jersey/guernsey-jersey-261213.osm.pbf (`-latest` redirects here) |
| Date | data to 2026-12-13; file modified 2026-12-14 00:41 GMT |
| Size | 3,931,076 bytes; HTTP 200; MD5 `305632a5304c955fb6e7b4cf876d3746` matches the published one |
| Licence | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Saved | `downloads/osm/` |

Counts are from Overpass (`out count;`, bbox above, data time 2026-12-14 17:37-18:06 UTC), stored in `overpass_counts.json`. The public server returned many 502/504 errors, so the last 51 counts went in one request. `pbf_stats.json` recomputes them from the extract and agrees to within a few features.

**Buildings: 11,657** (ways and relations; the same count inside the Jersey admin area)

| Tag | Count | Share |
|---|---|---|
| `height` | 3 | 0.03% |
| `building:levels` | 535 | 4.6% |
| `roof:levels` | 166 | 1.4% |
| `roof:shape` | 258 | 2.2% |
| `building:material` | 102 | 0.9% |
| `building:colour` | 77 | 0.7% |
| `roof:colour` | 58 | 0.5% |
| `roof:material` | 49 | 0.4% |

**Highways: 8,714 ways, about 1,349 km.** With `surface` 2,922; `maxspeed` 2,326; `sidewalk` 789; `lanes` 602; `lit` 571; `width` 34.

| Class | Ways | Class | Ways |
|---|---|---|---|
| service | 3,117 | living_street | 255 |
| footway | 1,897 | path | 214 |
| residential | 747 | steps | 200 |
| unclassified | 745 | tertiary | 118 |
| track | 462 | cycleway | 89 |
| secondary | 413 | pedestrian | 78 |
| primary | 264 | trunk | 77 |
| bridleway | 8 | motorway | 0 |

Per-class attribute coverage is in `pbf_stats.json` under `highway`.

**Other features** (nodes + ways + relations)

| Tag | n | Tag | n |
|---|---|---|---|
| natural=tree | 387 | landuse=residential | 2,276 |
| natural=tree_row | 43 | landuse=meadow | 907 |
| barrier=hedge | 475 (68 km) | landuse=farmland | 321 |
| barrier=wall | 197 (21 km) | landuse=grass | 248 |
| natural=wood | 216 | landuse=forest | 42 |
| natural=bare_rock | 211 | amenity=parking | 507 |
| natural=water | 132 | leisure=pitch | 173 |
| waterway=* | 126 | leisure=park | 129 |
| power=* | 111 | leisure=garden | 67 |
| natural=scrub | 109 | leisure=golf_course | 7 |
| natural=sand | 98 | man_made=pier | 38 |
| natural=beach | 53 | man_made=tower | 15 |
| natural=cliff | 26 | man_made=lighthouse | 4 |
| natural=heath | 4 | man_made=breakwater | 2 |

### How complete is it?
- **Land use: good.** `landuse`/`natural`/`leisure` polygons cover **73.1%** of the island's 120 km². Meadow 35.5 km², residential 17.7, farmland 11.5, wood 5.4, scrub 3.6.
- **Roads: looks good.** Not compared against an official network.
- **Buildings: incomplete.** A sample of 1,555 official "Major Building" centroids (every 20th record) found an OSM footprint under **38.8%** (45.5% in central St Helier, 35.8% elsewhere). The official layer has 48,339 major and minor buildings covering about 6.1 km²; OSM footprints total 3.0 km². This is an estimate: it compares positions, not outlines (`completeness.json`).

## B. Building footprints and heights from other sources

| Source | Covers Jersey? | Resolution / date | Licence | Size for Jersey | Verification |
|---|---|---|---|---|---|
| Overture 2026-11-18.0 | Yes, but buildings are 100% OSM | vector, Nov 2026 | [ODbL](https://docs.overturemaps.org/attribution/) (buildings, roads, land_use); CC BY 4.0 (land_cover) | 7 MB, 8 layers | 11,612 buildings pulled |
| GlobalBuildingAtlas LoD1 | Yes | vector with model heights; 2025 release | [CC BY-NC 4.0](https://huggingface.co/datasets/zhu-xlab/GBA.LoD1) for LoD1 and non-ODbL polygons | 1.8 MB | 18,176 buildings, all with height |
| GHSL GHS-BUILT-H R2023A | Yes | 100 m raster, 2018 | Reuse authorised with attribution ([page](https://human-settlement.emergency.copernicus.eu/download.php?ds=builtH)) | tile 8.9 MB | HTTP 200; 7,412 non-zero cells |
| Microsoft GlobalML footprints (2026-11-12) | **No** | - | ODbL | - | The one tile listed (France, quadkey 031313323): 59,814 buildings, 0 in the Jersey bbox. Western quadkey 031313322 is not listed |
| Google Open Buildings v3 | **No** | - | CC BY 4.0 / ODbL | - | S2 tile 481 returns 404 (control tile over Lagos returns 200) |
| EUBUCCO | No (published scope is EU-27 + Switzerland) | - | mostly ODbL | - | From [documentation and search](https://link.springer.com/10.1038/s41597-023-02040-2); files not tested, v0.2 scope not checked |

### Overture access
Root: `s3://overturemaps-us-west-2/release/2026-11-18.0/` or `https://overturemapswestus2.blob.core.windows.net/release/2026-11-18.0/` (GeoParquet). Release id from https://stac.overturemaps.org/catalog.json.

| Path under the root | Rows in bbox |
|---|---|
| `theme=buildings/type=building/*` | 11,612 |
| `theme=buildings/type=building_part/*` | 37 |
| `theme=transportation/type=segment/*` | 10,042 (9,984 road, 47 rail, 11 water) |
| `theme=base/type=land_cover/*` | 969 (all from ESA WorldCover) |
| `theme=base/type=land_use/*` | 4,910 |
| `theme=base/type=land/*` | 1,483 |
| `theme=base/type=water/*` | 943 |
| `theme=base/type=infrastructure/*` | 4,042 (1,157 barriers) |

The S3 paths were read with DuckDB; the Azure paths were listed (HTTP 200) for buildings, segment, land_cover and land_use.

Overture buildings: height 3; `num_floors` 534; `roof_shape` 258; `facade_material` 98; `facade_color` 47; `roof_material` 45. Source: OpenStreetMap for all 11,612. Saved in `downloads/overture/`.

### GlobalBuildingAtlas detail
- Query used: DuckDB bbox filter on `https://data.source.coop/tge-labs/globalbuildingatlas-lod1/w005_n50_e000_n45.parquet` (a third-party mirror, 854 MB whole tile). Official: `LoD1/europe/w005_n50_e000_n45.json` (775 MB) at https://huggingface.co/datasets/zhu-xlab/GBA.LoD1.
- 9,347 footprints come from OSM, 8,829 from the authors' own model ("ours2").
- It covers 59.2% of the official building sample (OSM: 38.8%), so it is the only gap-filler found.
- Heights look **low**: median 3.9 m; against OSM levels, 1 floor = 2.9 m, 2 = 4.2 m, 3 = 5.3 m.
- ODbL polygons alone (GBA.ODbLPolygon) are built from OSM and Microsoft, so they should add nothing here (not downloaded).

GHSL heights are low too (median of non-zero cells 2.5 m, p95 8.1 m): useful only as a weak relative prior.
URL: https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_BUILT_H_GLOBE_R2023A/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100/V1-0/tiles/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_54009_100_V1_0_R4_C18.zip

## C. Canopy and trees

| Source | Res / date | Licence | Verification over Jersey | Verdict |
|---|---|---|---|---|
| Meta/WRI CHM **v2** | 1.19 m Web Mercator; imagery 2015-04 to 2019-03 | [CC BY 4.0](https://registry.opendata.aws/dataforgood-fb-forestsv2/) | 4 tiles HTTP 200; 19.3% of land over 2 m, 11.8% over 5 m | **Use**, land-masked |
| Meta/WRI CHM v1 | 1.19 m; same imagery dates | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 2 tiles HTTP 200; 13.3% over 2 m, 9.0% over 5 m | Cross-check |
| ETH canopy height 2020 | 10 m, 2020 | [CC BY 4.0](https://langnico.github.io/globalcanopyheight) | HTTP 200, 202,841,349 bytes; 79.5% of land over 2 m, median 11 m | **Reject**: badly overestimates here |
| Copernicus HRL Tree Cover Density, Leaf Type, Small Woody Features | 5-10 m | Copernicus | **Not verified**: EEA map services were down | Unknown coverage |

**v2 tiles** (`https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/<quadkey>.tif`, zoom 10, cloud-optimised with overviews)

| Quadkey | Bytes |
|---|---|
| 0313133221 | 24,972,054 |
| 0313133223 | 9,839,931 |
| 0313133230 | 49,401,828 |
| 0313133232 | 64,728,768 |

**v1 tiles** (`.../forests/v1/alsgedi_global_v6_float/chm/<quadkey>.tif`, zoom 9, striped, no overviews): 031313322 (30,968,085 bytes), 031313323 (140,213,486 bytes). Tile index: `.../alsgedi_global_v6_float/tiles.geojson` (15,167,629 bytes).

Cautions for v2:
- 22.5% of **sea** pixels read over 2 m, so mask with the coastline. v1 is clean at sea.
- Imagery from February to April is leaf-off, which probably understates deciduous trees and hedges.
- Land percentages were sampled at about 12 m from overviews (`canopy_landmask.json`). No accuracy test against LiDAR was done.

## D. Land cover

| Source | Res / date | Licence | Access | Size | Verification |
|---|---|---|---|---|---|
| ESA WorldCover v200 | 10 m, 2021 | [CC BY 4.0](https://esa-worldcover.org/en/data-access) | https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N48W003_Map.tif | tile 61.5 MB; Jersey clip 215 KB | HTTP 200; window 4200×2280 read |
| Impact Observatory / Esri annual LULC | 10 m; AWS has 2017-2024, Esri's service lists through 2025 | [CC BY 4.0](https://registry.opendata.aws/io-lulc/) (data; Esri's hosted service has its own terms) | https://io-10m-annual-lulc.s3.amazonaws.com/30U_2024.tif | tile 110 MB; clip 73 KB | window 2573×2142 read |
| Dynamic World V1 | 10 m, per Sentinel-2 scene | [CC BY 4.0](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_DYNAMICWORLD_V1) | Google Earth Engine (needs an account) | - | Licence page only |
| CORINE 2018 (CEH edition for UK, Jersey, Guernsey) | 25 ha minimum unit, 2018 | [OGL](https://eidc.ac.uk/licences/ogl/plain), with EU funding acknowledgement | https://data-package.ceh.ac.uk/sd/084e0bc6-e67f-4dad-9de6-0c698f60e34d.zip | not measured | HTTP 200; Jersey named in the [title](https://catalogue.ceh.ac.uk/documents/084e0bc6-e67f-4dad-9de6-0c698f60e34d); contents not opened. Too coarse for this model |

WorldCover on Jersey land: tree 31.8%, grass 31.6%, crop 22.5%, built 12.9%, water 0.7%, bare 0.4%, wetland 0.1%.

Impact Observatory 2024 (non-water pixels in bbox): crops 57%, built 29%, trees 6.8%, rangeland 6.4%. It misses most hedgerow trees, so prefer WorldCover.

### Jersey government and local layers
Queried through public ArcGIS endpoints (metadata, counts and aggregates only; no geometry saved). "Disclaimer only" means the item has a no-warranty statement and © Government of Jersey, but **no grant of reuse**.

Base URL `G` = `https://services-eu1.arcgis.com/mUgkK1QjC37PAGmP/arcgis/rest/services`

| Layer | Endpoint | Contents (verified count) | Date | Licence |
|---|---|---|---|---|
| Tree crowns | `G/JerseyTreeDetails_public_view/FeatureServer/0` | 686,494 polygons; height 3-40.5 m, mean 8.7 | 2024-07 upload | Disclaimer only |
| Building footprints | `G/Building_Footprints_2022/FeatureServer/4` | 51,773 polygons (31,294 major, 17,045 minor, 2,090 glasshouses) | 2022; uploaded 2025-08 | **None stated** |
| 3D-flagged buildings | `G/Buildings3d/FeatureServer/0` | 19,105 dissolved polygons, no heights | 2024-07 | Disclaimer only |
| Phase 1 habitats | `G/Habitats/FeatureServer/0` (also `Phase_1_Habitat_Survey_2011_`) | 81,520 polygons with JNCC codes | 2011 photography | Disclaimer only / none |
| Field boundaries | `G/Boundary/FeatureServer/0` | 39,935 lines, 1,725 km (banks, hedges, walls, fences) | 2011 photography | Disclaimer only |
| Parishes / vingtaines | `G/Parish_Boundaries`, `G/Vingtaine_Boundaries` | 17 / 62 polygons | 2025-26 | None stated |
| Coastal National Park | `G/Coastal_National_Park_Proposed_WFL1/FeatureServer/0`, `/1` | 27 (2011) / 4 (2021) polygons | 2024-07 | Disclaimer only |
| Ecological / Geological SSI | `https://utility.arcgis.com/usrsvcs/servers/86e84c42f29a492b841dbefa247fa3d7/rest/services/SSI/Ecological_SSI/FeatureServer` (geological: `2b701b5e1043430ba3c2b397bf07edf4/.../Geological_SSI`) | 28 / 34 sites | - | Disclaimer only |
| Areas of Special Protection | `G/ASPs_as_published/FeatureServer/0` | 12 polygons | 2025-12 | **CC BY 4.0** |
| 2018 habitat survey (Digimap) | `https://services.arcgis.com/ICNdZmCzUU02e5fT/arcgis/rest/services/2018_Habitat_Survey_habitats/FeatureServer/0` | 26,248 polygons | 2018 | None stated |
| Tree points (MapMan Ltd) | `https://services7.arcgis.com/VGCbpEKWinc6NIRs/arcgis/rest/services/Jersey_ProximiTREE_Heights/FeatureServer/4` | 822,548 points with height | 2022 | None stated (third party) |

Of 313 public items in the government's ArcGIS organisation, only two carry an open licence (Areas of Special Protection, Public Toilets; both CC BY 4.0).

- **opendata.gov.je** ([OGL-J 1.0](https://opendata.gov.je/about)): timed out from this machine, so its catalogue was not queried. Search results showed no habitat, boundary or tree geodata there.
- **Jersey Biodiversity Centre** (now https://biodiversity.je): a species recording site; no downloadable habitat layer or open licence found.

## Files here

| Path | What |
|---|---|
| `sources.json` | Machine-readable version of these tables |
| `downloads/` | 26 MB kept: OSM extract, Overture subset, GBA subset (non-commercial), GHSL tile, WorldCover / ETH / Impact Observatory clips |
| `scripts/` | Scripts that produced the numbers (`meta_tiles.py` needs the v1 `tiles.geojson` downloaded again) |
| `*.json` | Raw results: Overpass, PBF, Overture, canopy, rasters, ArcGIS, completeness |
