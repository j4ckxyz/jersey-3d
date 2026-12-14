import * as THREE from 'three';
import { App } from './core/App';
import { G } from './core/globals';
import type { QualityName } from './core/quality';
import { llToWorld, worldToLl } from './geo/projection';
import type { Place } from './ui/Hud';
import type { World } from './world';
import { fetchRetry } from './util/net';

const params = new URLSearchParams(location.search);
const num = (k: string): number | undefined => {
  const v = params.get(k);
  if (v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const canvas = document.getElementById('view') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
const loadMsg = document.getElementById('loadmsg')!;
const bar = document.querySelector('#bar i') as HTMLElement;

function progress(f: number, msg: string): void {
  bar.style.width = `${Math.round(f * 100)}%`;
  loadMsg.textContent = msg;
}

async function boot(): Promise<void> {
  const q = params.get('q') as QualityName | null;
  const app = new App({ canvas, quality: q && ['low', 'medium', 'high', 'ultra'].includes(q) ? q : undefined });
  (window as unknown as { __jersey: unknown }).__jersey = { app, THREE, G };

  const t = params.get('time');
  if (t) {
    const ms = Date.parse(t);
    if (Number.isFinite(ms)) app.clock.setManual(ms, num('rate') ?? 0);
  }

  const { attachWorld } = await import('./world');
  const world = await attachWorld(app, progress);
  (window as unknown as { __jersey: Record<string, unknown> }).__jersey.world = world;
  if (world.trees && params.get('season') === 'summer') world.trees.seasonMode = 'summer';
  if (params.get('shadows') === '0') world.shadows.enabled = false;
  const fov = num('fov');
  if (fov && fov >= 5 && fov <= 110) {
    app.camera.fov = fov;
    app.camera.updateProjectionMatrix();
  }

  // default spawn: the Weighbridge, St Helier, looking towards the harbour
  const lat = num('lat') ?? 49.1832;
  const lon = num('lon') ?? -2.1071;
  progress(0.6, 'Loading surroundings');
  await world.prepare(lat, lon);
  app.goTo(lat, lon, num('yaw') ?? 200, num('h'), num('pitch') ?? 0);

  if (params.get('hud') !== '0') {
    const { Hud } = await import('./ui/Hud');
    const hud = new Hud(app, (place) => void visit(app, world, place));
    app.onFrame = () => hud.update();
    fetchRetry(`${import.meta.env.BASE_URL}data/places.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: Place[]) => hud.setPlaces(list))
      .catch(() => undefined);
  }

  app.start();
  progress(1, 'Ready');
  loading.classList.add('done');
}

/** Travel to a place: stream it in, then stand a little way off on dry land, facing it. */
async function visit(app: App, world: World, place: Place): Promise<void> {
  const v = place.view;
  if (v) {
    await world.prepare(v.lat, v.lon);
    app.goTo(v.lat, v.lon, v.yaw, v.height, v.pitch ?? 0);
    return;
  }
  await world.prepare(place.lat, place.lon);
  const c = llToWorld(place.lat, place.lon);
  const sea = app.ground.seaLevel();
  const hc = app.ground.height(c.x, c.z) ?? 0;
  // prefer standing to the south (the sun behind the viewer), then work round the compass
  let best = { x: c.x, z: c.z + 60, yaw: 0, score: -Infinity };
  for (const dist of [70, 110, 45]) {
    for (const bearing of [180, 150, 210, 120, 240, 90, 270, 45, 315, 0]) {
      const b = (bearing * Math.PI) / 180;
      const x = c.x + Math.sin(b) * dist;
      const z = c.z - Math.cos(b) * dist;
      const h = app.ground.height(x, z);
      if (h === null) continue;
      // dry, not far below or above the place, and a short walk rather than a climb
      const score = (h > sea + 0.4 ? 0 : -100) - Math.abs(h - hc) * 0.6 - (dist === 70 ? 0 : 3) - Math.abs(bearing - 180) / 60;
      if (score > best.score) best = { x, z, yaw: (bearing + 180) % 360, score };
    }
  }
  const ll = worldToLl(best.x, best.z);
  await world.prepare(ll.lat, ll.lon);
  app.controls.setMode('walk');
  app.goTo(ll.lat, ll.lon, best.yaw, undefined, 4);
}

boot().catch((err) => {
  console.error(err);
  loadMsg.textContent = `Failed to start: ${err instanceof Error ? err.message : String(err)}`;
});
