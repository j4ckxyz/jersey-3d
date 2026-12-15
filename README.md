# Jersey 3D

A true-to-scale 3D model of Jersey (Channel Islands) that you walk around in first person, in a
browser. The whole island is there: 120 km² of terrain, the 12 m tide over the real shape of the
shore, 590 km of roads, 17,000 buildings, half a million trees, and a physically based sky whose
sun and moon are where they are over Jersey at the time shown.

**Live site:** https://j4ckxyz.github.io/jersey-3d/

It is built entirely from open data (see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)), runs on
WebGL 2 with no server-side code, and streams only what is near you, so it starts in a few seconds
and works on modest hardware.

## Using it

| Key | |
| --- | --- |
| Click | look around with the mouse (`Esc` frees the pointer) |
| `W` `A` `S` `D` | walk at a real walking pace; `Shift` runs |
| `Space` | jump |
| `F` | fly / walk. Flying: `E` up, `Q` down, mouse wheel sets the speed |
| `M` | the list of places (146 landmarks, grouped) |
| `T` | back to live time; `[` and `]` step an hour |
| `H` | help |

The clock at the top right follows the real time in Jersey. Drag the slider, pick a date or choose
a speed to set your own; lighting, shadows, the tide, the season of the trees and the lights in
windows all follow.

Anything can also be set in the address:

| Parameter | Meaning |
| --- | --- |
| `lat`, `lon`, `yaw`, `pitch`, `h` | where to stand (WGS84 degrees), which way to look, height above the ground when flying |
| `time` | an ISO date-time such as `2026-06-21T05:00:00Z`; `rate` = seconds of world time per second |
| `q` | quality: `low`, `medium`, `high`, `ultra` (detected automatically otherwise) |
| `season` | `summer` forces full leaf |
| `fov`, `hud=0`, `fps`, `shadows=0` | field of view, no interface, frame counter, no shadows |

## How it works

```
open data ──► pipeline/ (Python) ──► public/data/ (tiles) ──► src/ (TypeScript + three.js) ──► browser
```

* **One frame of reference.** Everything is in Jersey Transverse Mercator (EPSG:3109) metres on the
  Jersey height datum: world x = easting − 40000, z = 70000 − northing, y = height. Nothing is
  scaled or exaggerated; the curvature of the Earth is applied in the vertex shaders.
* **One lighting model.** A Hillaire-style atmosphere (transmittance, multiple scattering and sky-view
  look-up tables) gives the sky, the colour and strength of sun and moon light and the aerial
  perspective, in physical units; exposure adapts like an eye. Every material is lit through the
  same few shader chunks (`src/core/globals.ts`, `src/sky/aerial.glsl.ts`, `src/shadow/shadow.glsl.ts`).
* **One material library.** Scanned, CC0 surfaces chosen in a single table
  (`pipeline/materials.py`) and packed for the browser; terrain, roads, walls, roofs and bark all draw
  on it, which is what keeps new content looking like the old.
* **Shadows from height maps.** Terrain and trees are swept into "shadow height" maps; buildings
  draw their shadows into them exactly (`src/shadow/ShadowField.ts`). The cost does not depend on how
  much is in view, so shadows are affordable on a small GPU.
* **Night from a light map.** After dusk some 6 000 street lamps come on. Their light is drawn from
  above into a map that every material reads (`src/town/StreetLights.ts`), with the buildings
  standing in its way, so a whole lit town costs two texture reads a pixel. Windows show the rooms
  behind them; shop fronts light the pavement; from across the bay the lamps are points of light.
  Exposure is held where lit windows keep their colour, as glare holds the eye's.
* **Streaming.** Terrain is a quadtree of 16-bit height tiles (512 m at the finest level, 2 m
  posts); roads, buildings and trees come as 512 m tiles of compact binary records, decoded in web
  workers. About 60 MB describes the island; a visit typically downloads 10 - 20 MB.

The source tree:

```
src/core        the app, clock, quality tiers, shared uniforms
src/sky         atmosphere, sun / moon / stars, exposure
src/terrain     height tiles, land cover, the ground shader
src/sea         tide prediction (harmonic, St Helier), waves, the water shader
src/vegetation  procedural trees, foliage textures, seasons
src/town        roads, buildings (procedural facades and interiors), street lamps
src/shadow      the shadow field
src/post        tone mapping, bloom, anti-aliasing
src/ui          the on-screen controls
pipeline/       everything that turns source data into tiles
content/        corrections and additions made by hand
research/       the surveys of data sources, landmarks and the look of the island that the build rests on
```

## Building it yourself

Requirements: Node 22+, Python 3.12, about 4 GB of disk for the downloaded source data.

```sh
npm install
python3 -m venv .venv && .venv/bin/pip install -r pipeline/requirements.txt

# 1. fetch the source data (Jersey's window of each data set only)
.venv/bin/python -I pipeline/fetch.py
.venv/bin/python -I pipeline/fetch_s2_tides.py
.venv/bin/python -I pipeline/fetch_textures.py
.venv/bin/python -I pipeline/fetch_foliage.py

# 2. build the tiles (in this order)
.venv/bin/python -I pipeline/osm_extract.py
.venv/bin/python -I pipeline/build_terrain.py        # heights, incl. the shore from tidal waterlines
.venv/bin/python -I pipeline/build_town.py           # roads and buildings; shapes the ground for them
.venv/bin/python -I pipeline/build_terrain.py --tiles
.venv/bin/python -I pipeline/build_surface.py        # land cover and ground colour
.venv/bin/python -I pipeline/build_canopy.py         # trees
.venv/bin/python -I pipeline/build_lights.py         # street lamps along the lit streets
.venv/bin/python -I pipeline/build_materials.py
.venv/bin/python -I pipeline/build_foliage.py
.venv/bin/python -I pipeline/build_places.py

# 3. run it
npm run dev            # http://127.0.0.1:5173
```

`npm run build` writes the static site to `dist/`; `tools/deploy.sh` builds and publishes it to
the `gh-pages` branch, which GitHub Pages serves. The generated tiles are deliberately not kept on
`main` (they are an 80 MB build product); the branch that is served holds them.

`node tools/shot.mjs` drives the real app in headless Chrome and saves screenshots; it is how the
rendering is checked (see the top of the file for its options).

## Adding to it

See [docs/ADDING_CONTENT.md](docs/ADDING_CONTENT.md): correcting or adding a building, adding a
place, a material, a kind of ground, or a whole new kind of object, in the same style as the rest.

## How accurate is it?

Positions are as good as OpenStreetMap (a few metres). Sizes and distances are true. Heights need
to be read with care:

* **Land elevation** comes from 30 m global data (GEDTM30). Hills, valleys and cliffs are in the
  right place and at the right height, but ground detail finer than about 30 m is not there. Jersey's
  1 m LiDAR survey exists but is not openly licensed; the pipeline would take it as a drop-in
  replacement.
* **The shore** between high and low water is measured from some thirty Sentinel-2 passes at known
  states of the tide (the "waterline method"), good to a few decimetres. The sea bed beyond is
  EMODnet's (roughly 100 m).
* **Ground colour** is Sentinel-2 at 10 m; close to, surfaces come from the material library, chosen
  by land cover.
* **Buildings**: outlines are OpenStreetMap's, which has about four in ten of the island's
  buildings. The rest are inferred along built-up streets from satellite land cover (they can be
  switched off). Storeys, roofs and wall materials are tagged on very few and are otherwise assigned
  by rule; facades are generated, not photographed.
* **Trees**: positions and heights from a 1 m canopy height model; species are inferred from
  satellite colour and setting.
* **Street lamps** are not surveyed (OpenStreetMap has eighteen of them): they are stood every
  25 - 45 m along the streets that are mapped as lit or lie in built-up areas. Which streets are lit
  is about right; where exactly each column stands is not.
* **Tides** are predicted from published harmonic constants for St Helier and agree with the tide
  tables to within a couple of decimetres. Not for navigation.

## Credits

All data sources and their licences are listed in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and
in the app under "Credits". Map data © OpenStreetMap contributors.
