# Jersey elevation and bathymetry data: findings (verified 2026-12-14)

AOI: lon -2.30 to -1.95, lat 49.13 to 49.32. Machine-readable list with HTTP status and size per URL: `sources.json`.

## Bottom line

- **I found no openly licensed elevation data finer than about 30 m that covers Jersey.** The Government of Jersey holds 1 m LiDAR (flown 2017, later 2019/2021) but does not publish it as open data.
- **Land:** use **GEDTM30** (30 m bare earth, CC BY 4.0).
- **Intertidal and seabed:** use **EMODnet DTM 2024** (about 115 x 75 m, CC BY 4.0), shifted by -5.78 m.
- **Tides:** use **TICON-4** St Helier constants (CC BY 4.0).
- The intertidal zone is the weak point. It is the most visible part of Jersey and no open grid resolves it well.

## Accuracy against LiDAR ground heights

Reference: every 100th record of the Government of Jersey tree layer (6,860 LiDAR-derived ground heights). Error is DEM minus LiDAR. These points sit under trees, so they lean towards wooded slopes and hedgerows and are not a uniform island sample.

| DEM | Type | Median error (m) | RMSE (m) | 95th pct abs (m) | Les Platons (ref ~136) | Airport (ref ~84) |
|---|---|---|---|---|---|---|
| GEDTM30 v1.2 | DTM | -0.51 | **2.28** | 5.0 | 128.9 (5x5 max 132.3) | 82.0 |
| EU_DTM v0.3 | DTM | -0.46 | 3.40 | 7.8 | 129.9 | 82.6 |
| AW3D30 | DSM | +0.41 | 3.45 | 7.7 | 130 | 82 |
| Copernicus GLO-30 | DSM | +1.43 | 3.88 | 8.8 | 131.3 (5x5 max 135.2) | 83.3 |
| NASADEM | DSM | +2.02 | 4.16 | 8.8 | 133 | 85 |
| EMODnet (land cells) | mixed | +0.19 | 4.28 | 9.8 | 129.7 (5x5 max 134.2) | 81.0 |

The LiDAR layer itself reaches 136.70 m at Les Platons, matching the known height.

## Candidates

### Open and usable

| Source (publisher) | Res / type | Vertical datum, CRS | Year | Licence | Format, size for Jersey |
|---|---|---|---|---|---|
| GEDTM30 v1.2 (OpenGeoHub; OpenTopography mirror) | 30 m DTM | EGM2008, EPSG:4326 | 2006-15 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | COG; 0.44 MB cut |
| Copernicus GLO-30 (ESA; AWS) | 30 m DSM | EGM2008, EPSG:4326 | 2011-15 | [WorldDEM-30 licence](https://docs.sentinel-hub.com/api/latest/static/files/data/dem/resources/license/License-COPDEM-30.pdf) | COG; 1.5 MB (W003), 22 MB (W002) |
| EU_DTM v0.3 (OpenGeoHub) | 30 m DTM | not verified, EPSG:3035 | 2000-18 | CC BY 4.0 | COG; 0.32 MB cut |
| AW3D30 (JAXA) | 30 m DSM | EGM96, EPSG:4326 | 2006-11 | [JAXA terms](https://earth.jaxa.jp/en/data/policy/) | GeoTIFF; 0.48 MB |
| NASADEM (NASA) | 30 m DSM | EGM96, EPSG:4326 | 2000 | NASA open data | GeoTIFF; 0.36 MB |
| EMODnet DTM 2024 | ~115 x 75 m topo-bathy | sea LAT, EPSG:4326 | 2024 release | [CC BY 4.0](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products) | GeoTIFF; 0.47 MB |
| SHOM Atlantic facade (HOMONIM) | ~100 m bathymetry, Jersey land empty | LAT or MSL, EPSG:4326 | 2015 | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) | 7z; 464 / 425 MB (whole facade, not downloaded) |

Direct URLs:

- GEDTM30 (432 GB global file; read only a window, see `scripts/window_cog.py`): `https://opentopography.s3.sdsc.edu/raster/GEDTM30/GEDTM30_be/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif`
- GLO-30: `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N49_00_W003_00_DEM/Copernicus_DSM_COG_10_N49_00_W003_00_DEM.tif` (all of Jersey is inside W003; swap in `W002` for the strip east of -2.00)
- EU_DTM: `https://opentopography.s3.sdsc.edu/raster/EU_DTM/EU_DTM_be/dtm_elev.lowestmode_gedi.eml_mf_30m_0..0cm_2000..2018_eumap_epsg3035_v0.3_OT.tif`
- AW3D30: `https://opentopography.s3.sdsc.edu/raster/AW3D30/AW3D30_global/ALPSMLC30_N049W003_DSM.tif`
- NASADEM: `https://opentopography.s3.sdsc.edu/raster/NASADEM/NASADEM_be/NASADEM_HGT_n49w003.tif`
- EMODnet WCS: `https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean&subset=Lat(49.13,49.32)&subset=Long(-2.30,-1.95)&format=image/tiff` (use `curl -g`); tile: `https://downloads.emodnet-bathymetry.eu/v12/E4_2024.tif.zip` (117 MB)
- SHOM 100 m: `https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/MNT_ATL100m_HOMONIM_PBMA_4326_PACK_DL/prepackage/MNT_FACADE_ATLANTIQUE_HOMONIM_PBMA/file/MNT_FACADE_ATLANTIQUE_HOMONIM_PBMA.7z` (`_NM` for mean sea level)

### Government of Jersey: what exists, and why it is restricted

| Item | What it is | Licence position |
|---|---|---|
| LiDAR DTM 1 m (2017) and 3D model (2019/2021) | Named in the [2021 flood risk assessment](https://www.gov.je/SiteCollectionDocuments/Planning%20and%20building/R%20Jersey%20Strategic%20Flood%20Risk%20Assessment%202021%20AECOM.pdf) and on [Digital Jersey](https://www.digital.je/initiatives/government-gis-data/) | Licensed on application. No download. **Worth asking for, with explicit permission to publish derived meshes.** |
| [JerseyTreeDetails](https://services-eu1.arcgis.com/mUgkK1QjC37PAGmP/arcgis/rest/services/JerseyTreeDetails_public_view/FeatureServer/0) | 686,494 crown polygons with `Ground`, `Elevation`, `Height` from the 2021 LiDAR | Publicly queryable, but only a warranty disclaimer and (c) Government of Jersey. **Do not commit it or anything built from it.** |
| `MSP_Oceanography` layers 1-2 and `Depth_contours_clipped` | 5 m depth contours and an intertidal polygon | Illustrative-use disclaimer only. Visual reference. |
| `maps.gov.je/arcgis/rest/services` | Public folders hold no elevation service (only a solar radiation picture) | n/a |
| `Building_Footprints_2022`, `Buildings3d` | Footprints without heights | No open licence stated |

### Checked and rejected

| Source | Result |
|---|---|
| SHOM 20 m "golfe normand-breton" DEM | **Does not cover Jersey.** Published extent is lat 48.55-48.95. URL works (64 MB). |
| SHOM Litto3D, IGN RGE ALTI | No Litto3D WMS layer intersects the AOI; IGN's altimetry API returns no data at Les Platons or the airport. |
| EMODnet high-resolution (HR-DTM) layers | None of the returned footprints intersects the AOI. |
| OpenTopography high-resolution / point clouds | Catalogue query over the AOI returned only global/continental grids. |
| Zenodo, PANGAEA | One keyword search each; nothing relevant. |
| AWS Terrain Tiles | Covers Jersey (EU-DEM, SRTM, GMTED, ETOPO1) but has spurious minima below -1000 m. |
| Esri Terrain3D | Real values over Jersey; terms do not allow redistributing extracted data. |
| FABDEM | CC BY-NC-SA 4.0 (non-commercial, share-alike), and its record also names a different licence. Not downloaded. |
| TanDEM-X EDEM 30 m | Needs registration and a user licence. |
| Copernicus EEA-10 | Restricted to eligible institutional users. |

## Tides and datums

"Local datum" below means the local Ordnance Datum at St Helier (Jersey Datum).

- **Chart Datum = local datum - 5.88 m** ([BODC](https://www.bodc.ac.uk/data/documents/nodb/277385/), [NTSLF](https://ntslf.org/tides/datum), also the Shoreline Management Plan appendix B(a)).
- Levels from the [Ports of Jersey 2020 handbook](https://cdn.ports.je/web/Download%202020%20Mariners%20Handbook%20and%20Tide%20Times%20pdf.pdf), p.18:

| Level | HAT | MHWS | MHWN | MSL | MLWN | MLWS | LAT |
|---|---|---|---|---|---|---|---|
| m above Chart Datum | 12.2 | 11.0 | 8.1 | 6.03 | 4.0 | 1.4 | 0.1 |
| m local datum | +6.32 | +5.12 | +2.22 | +0.15 | -1.88 | -4.48 | -5.78 |

Harmonic constants from [TICON-4](https://doi.org/10.17882/109129) (BODC record, 1992-2025). All 50 are in `st_helier_tidal_constituents.json`. Phases are Greenwich phase lags.

| Constituent | M2 | S2 | N2 | K2 | K1 | O1 | M4 | MS4 |
|---|---|---|---|---|---|---|---|---|
| Amplitude (m) | 3.342 | 1.304 | 0.657 | 0.370 | 0.093 | 0.080 | 0.192 | 0.147 |
| Phase (deg) | -177.92 | -128.21 | 165.23 | -130.61 | 97.19 | -13.55 | -59.39 | -3.28 |

`scripts/check_tide.py` synthesises tides from 16 of these in UTC. Against the handbook predictions for 1, 5 and 13 January 2020 it is within about 20 minutes and 0.4 m (13 January high water: handbook 08:03 at 11.20 m, synthesis 08:03 at 11.09 m).

## Recommended merge

Work in metres on the local datum.

1. **Land:** GEDTM30. Treat EGM2008 as equal to the local datum. The residual (median -0.5 m on the LiDAR points) may be datum offset or model bias; I could not separate them.
2. **Land mask:** GLO-30 > 0.5 m, or an OpenStreetMap coastline (ODbL, with its attribution and share-alike terms). GEDTM30 sea cells are nodata or about 0, and GLO-30 sea is exactly 0.
3. **Sea and intertidal:** for non-land cells only, `z = z_EMODnet - 5.78`. Do **not** shift EMODnet land cells: they already agree with LiDAR (median +0.19 m), so the composite mixes datums at the coast. For SHOM, PBMA takes -5.78 and NM takes +0.15.
4. **Blend** over 100-200 m at the coast. EMODnet cells straddling the shore mix land and sea values, so check for steps and false ledges at sea walls and cliffs.
5. **Water surface:** `z(t) = 0.15 + sum f*A*cos(V + u - g)`.

LAT varies a little around the island and EMODnet's LAT surface is modelled, so expect a few decimetres of uncertainty in the -5.78 m.

### The intertidal gap

Inside the government's intertidal polygon (cells that GLO-30 calls sea), EMODnet has a median of 1.3 m and a 95th percentile of 5.1 m above LAT. With an 11 m tidal range I would expect drying heights to reach higher, so I infer the reefs and beaches are smoothed or too low. Two options, neither tested:

- Build a waterline DEM from free Sentinel-2 scenes taken at different tide heights (computed from TICON-4). The very large range suits this method well, at about 10 m horizontally.
- Ask the Government of Jersey for the LiDAR.

## Attribution strings

- GEDTM30: "GEDTM30, OpenGeoHub, CC BY 4.0" (and EU_DTM likewise if used).
- GLO-30, if modified: "produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved".
- EMODnet: "EMODnet Bathymetry Consortium, EMODnet Digital Bathymetry (DTM 2024), CC BY 4.0. Not for navigation."
- TICON-4: "Hart-Davis et al., TICON-4, SEANOE, https://doi.org/10.17882/109129, CC BY 4.0".

## Not verified

- `opendata.gov.je` timed out from this machine, so I could not check it for elevation data or read the Open Government Licence - Jersey there.
- Digimap (`digimap.je` redirects to `digimapci.com`): I saw no public height product or price; "commercial" rests on the Government's licensing pages.
- ADMIRALTY Marine Data Portal: the bathymetry folder needs a token; I found no Jersey survey download. Jersey waters are outside the UK EEZ.
- Channel Coastal Observatory: the resources page responds and does not mention Jersey; I did not query its catalogue.
- SHOM 100 m: coverage checked by map preview only.
- Source list behind Esri's elevation for Jersey: not determined.
- The vertical datum of the tree layer and of EU_DTM is inferred or unstated.

## Downloads (`downloads/`, 43 MB on disk; about 100 MB transferred in all)

`glo30/` (both tiles), `gedtm30/`, `eudtm/`, `aw3d30/`, `nasadem/`, `emodnet/`, `terrain_tiles/`, `ticon/` (regional extract), `shom/` (preview image), `govje/` (validation sample and polygon), `docs/` (reference pages and PDFs).

**Keep `downloads/` out of the public repo.** `govje/` and `docs/` hold material with no redistribution licence. A `.gitignore` here excludes the folder.
