# Adding to the model

The model is made so that new pieces come out looking like the rest. Three things do that, and
anything you add should go through them:

1. **The frame.** Positions are Jersey Transverse Mercator metres on the Jersey datum
   (`pipeline/common.py`, `src/geo/projection.ts`): world `x = E − 40000`, `z = 70000 − N`,
   `y` = height in metres. Use real sizes.
2. **The material library.** `pipeline/materials.py` is the one table of surfaces. A wall, a
   road or a rock is "made of" a named material from it; nothing carries its own textures.
3. **The light.** Shaders take the sun, sky, exposure, haze and shadows from shared chunks
   (`src/core/globals.ts`, `src/sky/aerial.glsl.ts`, `src/shadow/shadow.glsl.ts`), never from
   constants of their own. Colours are linear albedo (how much light the surface reflects), so a
   white wall is about 0.8, tarmac about 0.1 and nothing is "pre-lit".

After any change to `pipeline/` or `content/`, re-run the steps it affects (the order is in the
README) and look at the result with `npm run dev` or `node tools/shot.mjs`.

## Correct or add a building

Edit `content/buildings.json`. Each entry of `edits` names a building by a point inside it and
says what to change, or adds one that the map lacks:

```json
{
  "edits": [
    { "at": [49.18312, -2.10835], "set": { "levels": 4, "roof": "hip", "wall": "granite_coursed", "roofmat": "slate" } },
    { "at": [49.18401, -2.10522], "set": { "style": "town", "shops": true, "colour": "#e8dcc0" } },
    { "at": [49.19120, -2.09410], "remove": true },
    { "add": { "outline": [[49.2101, -2.1302], [49.2101, -2.1300], [49.2102, -2.1300], [49.2102, -2.1302]], "building": "house" },
      "set": { "levels": 2, "roof": "gable", "wall": "granite_rubble" } }
  ]
}
```

| `set` key | Values |
| --- | --- |
| `levels` | storeys |
| `floor` or `height` | storey height (m), or the height of the eaves above the ground (m) |
| `roof` | `gable`, `hip`, `flat`, `pyramid`, or `skel` (pitched all round, following any outline; `rise` caps it with a flat top) |
| `pitch` | roof pitch in degrees |
| `wall` | `render`, `roughcast`, `granite_rubble`, `granite_coursed`, `ashlar`, `brick`, `concrete`, `metal`, `glass`, `wood` |
| `roofmat` | `slate`, `pantile`, `concrete_tile`, `corrugated`, `flat`, `glass` |
| `style` | how the fronts are laid out: `house`, `town` (terraced town fronts, sash windows), `modern`, `shed`, `glass` (glasshouse), `historic` (tall windows), `plain` (no openings), `bunker` |
| `colour` | paint colour, `"#rrggbb"` as it looks, used by `render` and `roughcast` walls |
| `shops` | `true` for shop fronts all along the ground floor |
| `chimneys`, `name` | 0 - 2; a label |

Then `python -I pipeline/build_town.py` (and the terrain, land-cover and tree steps after it,
because buildings shape the ground they stand on). Better still, where the building is simply
missing or wrong on the map, fix it in OpenStreetMap: the next build picks it up, and everyone
else gets it too. The tags that are read: `building=*`, `building:levels`, `roof:shape`,
`building:material`.

## Add a place to the list

Append to `content/places.json` and run `python -I pipeline/build_places.py`:

```json
[
  { "name": "La Hougue Bie", "group": "Prehistoric sites", "lat": 49.2006, "lon": -2.0638, "note": "Grouville",
    "view": { "lat": 49.2001, "lon": -2.0640, "yaw": 20, "pitch": 3 } }
]
```

`view` (where to stand and which way to face) is optional; without it the app picks a dry spot
to the south and faces the place.

## Add or change a material

1. Pick a CC0 texture set from Poly Haven or ambientCG and add a line to `MATERIALS` in
   `pipeline/materials.py`: its `source`, `id` and `size`, the real edge length in metres of one
   repeat. Get the size right: it is what keeps brick the size of brick.
2. `python -I pipeline/fetch_textures.py && python -I pipeline/build_materials.py`.
3. Refer to it by name: in `CLASS_LOOK` (`src/terrain/Surface.ts`) for ground, `SURFACE_LOOK`
   (`src/town/Roads.ts`) for roads, `WALL_LOOK` / `ROOF_LOOK` (`src/town/Buildings.ts`) for buildings.
   Each of those tables also holds the albedo the material is brought to.

## Add a kind of ground

Land cover is one class per 2 m cell (`CLASSES` in `pipeline/build_surface.py`, at most 32).
Add the name there, a rule that assigns it (an OpenStreetMap tag in `AREA_RULES`, or a test on the
rasters), and its look in `CLASS_LOOK` in `src/terrain/Surface.ts`. Classes are appended, never
reordered, because their index is what the tiles store.

## Add a new kind of object

A module is a class with `update(app, dt)` that adds its meshes to the scene
(`src/vegetation/Trees.ts` and `src/town/Buildings.ts` are the patterns to copy). It is created
and registered in `src/world.ts`. To belong to the same world it should:

* **stream** in 512 m tiles named `<tx>_<ty>` on the grid of the terrain's level 6, fetched through
  `data.workers` so decoding stays off the main thread, with an `idle()` that reports when it is done;
* **be lit like everything else**: include `SHADOW_PARS` and `AERIAL_PARS` in its fragment shader,
  spread `shadows.uniforms` and the globals `G` into its uniforms, compute
  `albedo × (uKeyColor × N·L × sunVisibility(...) / π + ambient + lampLight(vRel) / π)` and finish
  with `applyAerial(...)`. `lampLight` is the street lamps' light on level ground at that spot; it
  comes with `SHADOW_PARS` and is zero by day. Positions are passed relative to the camera (`vRel`),
  which keeps precision 20 km from the origin. Mind the limit of 16 textures to a material that
  WebGL 2 guarantees: the ground's shader is at it;
* **cast shadows**: soft things (foliage) add a mesh to `shadows.occluders` that draws their height
  from above; hard-edged things add their top faces and edge "skirts" to `shadows.solids`
  (`Buildings.install` shows both in thirty lines). Call `shadows.touch()` when they change;
* **be solid** if you should not walk through it: extend `app.ground.collide` in `src/world.ts`;
* **respect the quality tier** (`src/core/quality.ts`): draw distance and density come from there,
  so that the low tier stays light.

## Add a kind of street lamp

Lamp types are a table at the top of `src/town/StreetLights.ts`: height, arm, luminous flux, the
shape of the pool of light, colour. Append a row, give it a model in `lampModel` (a few tubes and
boxes), and have `pipeline/build_lights.py` write its index for the streets that should have it.
To move, add or remove single lamps, edit the rules in that script: it re-runs in a second.

## Checking your work

`node tools/shot.mjs --lat 49.1847 --lon -2.1080 --yaw 298 --time 2026-06-21T11:00:00Z --out shot.png`
renders the real app headlessly and waits until streaming has settled. `--batch views.json` takes
a list of views; `--q low` checks the low tier. Look at new content at noon, at a low sun and at
night, from the ground and from the air, before calling it done.
