"""Step 1: fetch the open source data the build needs into .cache/raw (windowed reads where the
source is a cloud-optimised GeoTIFF, so only Jersey's bytes are transferred)."""
from __future__ import annotations

import sys

import numpy as np
import rasterio
from rasterio.windows import from_bounds

from common import BBOX_LAT, BBOX_LON, RAW, download, log

GEDTM = "https://opentopography.s3.sdsc.edu/raster/GEDTM30/GEDTM30_be/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif"
GLO30 = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N49_00_{t}_00_DEM/Copernicus_DSM_COG_10_N49_00_{t}_00_DEM.tif"
EMODNET = (
    "https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean"
    "&subset=Lat({a},{b})&subset=Long({c},{d})&format=image/tiff"
)
OSM = "https://download.geofabrik.de/europe/guernsey-jersey-latest.osm.pbf"
S2_BASE = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/30/U/WV/{y}/{m}/{scene}/{band}.tif"
# cloud-free scenes picked by the imagery survey (research/imagery): late May 2026 near high
# water, and a low-water scene from July 2025.
S2_SCENES = {
    "summer": ("2026", "5", "S2C_30UWV_20260525_0_L2A"),
    "lowtide": ("2025", "7", "S2A_30UWV_20250711_0_L2A"),
}
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N48W003_Map.tif"
# Meta / WRI canopy height v2 (about 0.8 m): the four tiles (quadkeys) that cover Jersey
CHM = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/{q}.tif"
CHM_TILES = ("0313133221", "0313133223", "0313133230", "0313133232")


def window_cog(url: str, dest, bounds, bounds_crs="EPSG:4326"):
    """Copy just a bounding box out of a remote COG."""
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    log("window", url.split("/")[-1])
    env = dict(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_USERAGENT="jersey3d-pipeline/0.1",
        GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", GDAL_HTTP_MULTIPLEX="YES", GDAL_HTTP_VERSION="2", VSI_CACHE="TRUE", GDAL_HTTP_MAX_RETRY="4",
        GDAL_HTTP_RETRY_DELAY="2",
    )
    with rasterio.Env(**env):
        with rasterio.open(url) as src:
            b = bounds
            if str(src.crs) != bounds_crs:
                from rasterio.warp import transform_bounds

                b = transform_bounds(bounds_crs, src.crs, *bounds, densify_pts=21)
            win = from_bounds(*b, transform=src.transform).round_offsets().round_lengths()
            win = win.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
            data = src.read(window=win)
            profile = src.profile.copy()
            profile.update(
                driver="GTiff", height=data.shape[1], width=data.shape[2], transform=src.window_transform(win),
                compress="deflate", predictor=2 if data.dtype.kind in "iu" else 3, tiled=True, blockxsize=256, blockysize=256,
            )
            profile.pop("photometric", None)
            # write under another name first: an interrupted run must not leave a file that looks complete
            tmp = dest.with_name(dest.stem + ".part" + dest.suffix)
            with rasterio.open(tmp, "w", **profile) as dst:
                dst.write(data)
            tmp.rename(dest)
    log("  ->", dest.name, data.shape, data.dtype, f"{dest.stat().st_size / 1e6:.2f} MB")
    return dest


def main(which: set[str]):
    bounds = (BBOX_LON[0], BBOX_LAT[0], BBOX_LON[1], BBOX_LAT[1])
    if "dem" in which:
        window_cog(GEDTM, RAW / "dem" / "gedtm30.tif", bounds)
        for t in ("W003", "W002"):
            download(GLO30.format(t=t), RAW / "dem" / f"glo30_{t}.tif", 1000)
        url = EMODNET.format(a=BBOX_LAT[0] - 0.02, b=BBOX_LAT[1] + 0.02, c=BBOX_LON[0] - 0.02, d=BBOX_LON[1] + 0.02)
        download(url, RAW / "dem" / "emodnet.tif", 1000)
    if "osm" in which:
        download(OSM, RAW / "osm" / "guernsey-jersey.osm.pbf", 100000)
    if "s2" in which:
        for name, (y, m, scene) in S2_SCENES.items():
            for band in ("B02", "B03", "B04", "B08", "B11", "SCL"):
                window_cog(S2_BASE.format(y=y, m=m, scene=scene, band=band), RAW / "s2" / name / f"{band}.tif", bounds)
    if "worldcover" in which:
        window_cog(WORLDCOVER, RAW / "landcover" / "worldcover2021.tif", bounds)
    if "chm" in which:
        for q in CHM_TILES:
            download(CHM.format(q=q), RAW / "chm" / f"{q}.tif", 1_000_000)


if __name__ == "__main__":
    args = set(sys.argv[1:]) or {"dem", "osm", "s2", "worldcover", "chm"}
    main(args)
