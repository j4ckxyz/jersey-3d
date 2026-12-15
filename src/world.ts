import type { App } from './core/App';
import { G } from './core/globals';
import { llToWorld } from './geo/projection';
import { MaterialLibrary } from './materials/MaterialLibrary';
import { Ocean } from './sea/Ocean';
import { ShadowField } from './shadow/ShadowField';
import { Surface } from './terrain/Surface';
import { Terrain } from './terrain/Terrain';
import { TerrainData } from './terrain/TerrainData';
import { Buildings } from './town/Buildings';
import { Roads } from './town/Roads';
import { StreetLights } from './town/StreetLights';
import { Trees } from './vegetation/Trees';

export interface World {
  data: TerrainData;
  terrain: Terrain;
  ocean: Ocean;
  shadows: ShadowField;
  trees: Trees | null;
  roads: Roads | null;
  buildings: Buildings | null;
  lights: StreetLights | null;
  /** stream in everything needed to stand at a place, so that arriving there is instant */
  prepare(lat: number, lon: number): Promise<void>;
}

/** Assembles the world out of its modules. Each one registers itself with the app. */
export async function attachWorld(app: App, progress: (f: number, msg: string) => void): Promise<World> {
  progress(0.15, 'Loading terrain');
  const q = app.quality;
  const data = await TerrainData.load(`${import.meta.env.BASE_URL}data/`);
  const overview = await data.loadOverview();
  const shadows = new ShadowField(app.renderer, data, overview, q);
  // one library of scanned materials for the ground, the roads and the bark of trees ...
  const matUrl = `${import.meta.env.BASE_URL}assets/gen/materials/`;
  const library = await MaterialLibrary.load(app.renderer, data.workers, matUrl, [...new Set([...Surface.materialNames(), ...Roads.materialNames(), 'bark'])], Math.min(q.textureSize, 1024), q.anisotropy);
  const surface = await Surface.create(app, data, library, shadows);
  const terrain = new Terrain(data, surface, q);
  // drawn first: roads are painted onto it before anything else is drawn (see town/Roads.ts)
  terrain.group.renderOrder = -3;
  app.scene.add(terrain.group);
  app.modules.push(terrain);

  progress(0.4, 'Raising the tide');
  const ocean = new Ocean(overview, q);
  app.scene.add(ocean.mesh);
  app.modules.unshift(ocean); // first: the tide level it sets is used by everything else
  app.seeThrough = true;

  progress(0.5, 'Planting trees');
  const trees = await Trees.create(app, data, library, shadows);
  if (trees) {
    app.scene.add(trees.group);
    app.modules.push(trees);
  }

  progress(0.55, 'Laying roads');
  const roads = await Roads.create(app, data, library, shadows);
  if (roads) {
    app.scene.add(roads.group);
    app.modules.push(roads);
  }
  // ... and a second, of walls and roofs, which are never seen as large as the ground underfoot
  const townLibrary = await MaterialLibrary.load(app.renderer, data.workers, matUrl, Buildings.materialNames(), q.name === 'high' || q.name === 'ultra' ? 1024 : 512, q.anisotropy);
  const buildings = await Buildings.create(app, data, townLibrary, shadows);
  if (buildings) {
    app.scene.add(buildings.group);
    app.modules.push(buildings);
  }
  const lights = await StreetLights.create(app, data.baseUrl, shadows);
  if (lights) {
    app.scene.add(lights.group);
    app.modules.push(lights);
  }
  app.modules.push(shadows); // last: it draws what the others have streamed in this frame

  app.ground = {
    height: (x, z) => data.heightAt(x, z),
    seaLevel: () => G.uSeaLevel.value,
    collide: (x, z, y, r, out) => {
      out.set(x, z);
      if (buildings) buildings.collide(out.x, out.y, y, r, out);
      if (trees) trees.collide(out.x, out.y, y, r, out);
    },
    outside: buildings ? (x, z, out) => buildings.outside(x, z, out) : undefined,
  };
  return {
    data,
    terrain,
    ocean,
    shadows,
    trees,
    roads,
    buildings,
    lights,
    prepare: async (lat, lon) => {
      const p = llToWorld(lat, lon);
      await Promise.all([data.preloadAt(p.x, p.z), buildings?.preloadAt(p.x, p.z)]);
    },
  };
}
