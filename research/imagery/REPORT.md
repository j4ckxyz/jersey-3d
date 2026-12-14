# Jersey imagery: what can be used (checked 14 Dec 2026)

Area: lon -2.30 to -1.95, lat 49.13 to 49.32. Test points: St Helier, La Corbière, Gorey.

## Recommendation

**Texture to commit to the public repo: Sentinel-2 L2A, 10 m, scene `S2C_30UWV_20260525_0_L2A`** (25 May 2026). It is open, sharp for its resolution, green, and has 0.11 km² of SCL-flagged cloud in the area. Credit: `Contains modified Copernicus Sentinel data 2026`.

- For a low-water look (reefs and beaches exposed), use `S2A_30UWV_20250711_0_L2A`.
- For a small high-detail patch, add the two CC BY 4.0 drone orthophotos at Grosnez Castle and Le Pinacle (2 to 3 cm).
- No redistributable source better than 10 m was found that covers the whole island.

**Visual reference only (do not commit any of these tiles):**

1. **IGN SPOT 6/7 2023 and 2024, 1.5 m.** No key needed, whole island, one near high water (2023) and one at low water (2024).
2. **Esri World Imagery, 0.31 m.** The sharpest found. St Helier and Gorey dates have some cloud or haze.

## Comparison

| Source | GSD | Date over Jersey | Over Jersey | Re-host tiles? | Real request result |
|---|---|---|---|---|---|
| Sentinel-2 L2A COG | 10 m | chosen per scene | full | **Yes**, with credit | 206 on all 20 recommended assets |
| EOX cloudless 2016 | 10 m | 2016 composite | full | **Yes**, CC BY 4.0 | 200, real |
| EOX cloudless 2018-2025 | 10 m | per year | full | Non-commercial, share-alike | 200, real (2024, 2025 tested) |
| OpenAerialMap drone (2 sites) | 2-3 cm | 7 Jul 2021 | two headlands only | **Yes**, CC BY 4.0 | 200, real |
| IGN SPOT 2023 / 2024 | 1.5 m | year only | whole island | Unclear, treat as no | 200 to z17, 404 at z18 |
| Other IGN ortho layers | - | - | nothing | - | 404 or blank tile |
| Esri World Imagery | 0.31 m | 8 Sep 2025; Corbière 25 Apr 2021 | full to z19 | No | 200 real to z19; z20 placeholder |
| Govt of Jersey orthophoto | 0.10 m | annual | whole island | No, paid licence | no public endpoint found |
| Copernicus VHR 2018/2021 | 2 m | 2018 / 2021 | **not verified** | view-only for public | 503 (EEA outage) |
| Maxar Open Data | - | - | no Jersey event | - | catalogue 200 |
| Google | not verified | not verified | not tested | No | 403 without key |
| Mapbox | not verified | not verified | not tested | No | 401 without token |
| MapTiler | not verified | not verified | not tested | No | 403 without key |
| Bing / Azure Maps | not verified | not verified | not tested | No | 401 (Azure) |

Sample images: [Sentinel-2 scenes](samples/sentinel2/contact_sheet.jpg), [SPOT island coverage](samples/ign/spot_z11_island.jpg), [SPOT close-ups](samples/ign/sheet_z16_17.jpg), [Esri](samples/esri/sheet.jpg), [EOX](samples/eox/sheet.jpg), [drone](samples/oam/sheet.jpg).

## Sentinel-2

One MGRS tile, **30UWV** (EPSG:32630). The 11:17 UTC overpass covers the whole area. The 11:27 overpass misses all three test points, despite often showing 0% cloud.

URL pattern:
`https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/30/U/WV/{year}/{month}/{scene}/{B02|B03|B04|B08|TCI}.tif`

| Scene | Date | Tile cloud % | "Land" km² (NIR) | Tide (inferred) | Notes |
|---|---|---|---|---|---|
| `S2C_30UWV_20260525_0_L2A` | 25 May 2026 | 0.01 | 128 | higher (neaps) | **primary**; some surf on the west coast |
| `S2C_30UWV_20250430_0_L2A` | 30 Apr 2025 | 0.06 | 128 | mid | green alternative |
| `S2A_30UWV_20250711_0_L2A` | 11 Jul 2025 | 0.01 | 139 | low (springs) | **low-water variant** |
| `S2C_30UWV_20260624_0_L2A` | 24 Jun 2026 | 0.87 | 127 | higher (neaps) | alternative |

Other full-coverage, low-cloud scenes (all in `sources.json`): 2 Apr 2025 (turbid sea), 10 Aug 2025 (low water), 27 May 2026 (low-ish, thin cloud over sea), 29 Jul 2026 (most exposed, glint in the south-east), 3, 13 and 15 Aug 2026 (parched brown fields), 12 Sep 2026 (some cloud), 22 Sep 2026 (very dark sea).

**Tide is an estimate** from lunar age and the area that is bright in near-infrared. It was not checked against tide tables.

Processing notes:
- Earth Search has `boa_offset_applied: true`. Use reflectance = DN × 0.0001 and **ignore** the `-0.1` offset listed in `raster:bands`. Water pixel values confirm this.
- The TCI asset is dark. Apply a gamma or brightness lift, or build the RGB from B04/B03/B02.
- The whole area is about 2,550 × 2,100 px at 10 m, so one reprojected texture is small enough to commit.
- Licence: [Copernicus Sentinel legal notice](https://sentinel.esa.int/documents/247904/690755/Sentinel_Data_Legal_Notice).

## EOX Sentinel-2 cloudless

- WMTS: `https://tiles.maps.eox.at/wmts/1.0.0/{layer}/default/g/{z}/{y}/{x}.jpg`
- Layers: `s2cloudless_3857` (2016), `s2cloudless-2017_3857` … `s2cloudless-2025_3857`.
- Licences as stated in the WMTS capabilities: 2016 and 2017 are CC BY 4.0; 2018 to 2025 are CC BY-NC-SA 4.0, with a separate licence for commercial use ([cloudless.eox.at](https://cloudless.eox.at/)).
- Zoom: the grid goes to z21, but native detail stops around z14.
- Credit: `EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data <year>)`.
- The sea is very dark and flat, so a single chosen scene looks better for this island.
- I did not check EOX's fair-use rules for bulk tile download.

## IGN SPOT (view only)

`https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHO-SAT.SPOT.2023&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg` (also `.2024`)

Why I would not re-host it:
- The [IGN metadata](https://data.geopf.fr/csw?SERVICE=CSW&VERSION=2.0.2&REQUEST=GetRecordById&ID=IGNF_ORTHO-SAT_SPOT) says Licence Ouverte.
- The same record links a [restrictive Airbus licence](https://theia.sedoo.fr/wp-content-theia/uploads/sites/6/2026/01/Licence-SPOT-6-7-DINAMIS-GEOSUD_v2.pdf) for source-image downloads.
- [DINAMIS](https://dinamis.data-terra.org/pleiades-spot-6-7-open-data-pour-les-donnees-acquises-sur-le-territoire-national/) describes the open-data grant as covering images acquired over **French national territory**. Jersey is not.

That reading is mine, not a legal ruling. If 1.5 m textures matter, ask IGN (the geoservices support address is in the metadata record) whether the Jersey pixels may be redistributed.

## Government of Jersey

- A [10 cm orthophoto](https://www.gov.je/PlanningBuilding/JerseyMappingService/pages/digital.aspx) is flown every year. It is sold through [Europa Technologies](https://europa.uk.com/map-data/jersey/government-of-jersey/aerial-photography) and Digimap (Jersey). A [startup licence scheme](https://www.digital.je/initiatives/government-gis-data/) exists but is time-limited and revocable.
- `https://maps.gov.je/arcgis/rest/services` is readable. It has an `Aerial_Photos` folder that lists **no services** to anonymous users. I did not guess at hidden service names.
- The other public services there, on `roadworks.gov.je` and in the government's ArcGIS Online items are maps and vectors. The one public web map with imagery uses Esri's.
- [OGL-Jersey](https://gov.je/servicemanual/opendata/pages/open-government-licence-jersey-ogl-j-v1-0.aspx) applies to datasets on opendata.gov.je. That portal timed out, so its catalogue is **unchecked**; web searches showed no imagery dataset.
- Practical route to 10 cm: ask the Jersey Mapping Service for written permission to publish derived tiles.

## Proprietary sources: may a free public page use them?

| Source | Re-host | Streaming at runtime |
|---|---|---|
| Esri World Imagery | No. The [item page](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) says it is not for offline tile export. | Under the Esri Master License Agreement with attribution `Esri, Vantor, Earthstar Geographics, and the GIS User Community`. The tile URL answers without a key, but I did **not** verify that keyless use on your own site is permitted. Assume you need an ArcGIS developer account and key. |
| Google | No. [Policies](https://developers.google.com/maps/documentation/tile/policies) bar pre-fetching, storing and redistributing. | Map Tiles API with key, billing and logo. The same policy bars building **3D or terrain models** from its imagery, so draping it on your terrain looks prohibited. |
| MapTiler | No. [Terms](https://www.maptiler.com/terms/cloud/) bar server-side caching, redistribution and bulk download. | Key, attribution, direct requests from each user's browser. Free plan is non-commercial. |
| Mapbox | No (I did not retrieve the exact caching clause). | Access token and attribution; check the Product Terms. |
| Bing / Azure Maps | No. [Azure terms](https://www.microsoft.com/licensing/terms/productoffering/MicrosoftAzure/MCA) restrict derived databases. | Bing free accounts ended June 2025. Azure Maps needs an account and key. |

## Not verified

- Exact acquisition date of the SPOT 2023/2024 pixels over Jersey.
- Copernicus VHR mosaic coverage (service was down).
- opendata.gov.je catalogue (timed out).
- Tide heights.
- Google, Mapbox, MapTiler and Azure imagery quality (no accounts created).
- Planet and Airbus sample datasets, and NASA/USGS archives, were not searched in depth. Landsat (15-30 m) is coarser than Sentinel-2.

## Files

- `sources.json`: all sources, endpoints and per-request results.
- `samples/`: sample tiles and previews. Third-party imagery, kept for local reference only; **do not commit this folder** to the public repo.
- `scripts/`: the throwaway query scripts.

Download volume was about 38 MB (my estimate, not metered), mostly Sentinel-2 preview reads. About 4 MB is kept on disk.
