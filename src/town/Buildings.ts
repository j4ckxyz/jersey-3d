import * as THREE from 'three';
import { G } from '../core/globals';
import type { App, WorldModule } from '../core/App';
import type { Quality } from '../core/quality';
import type { MaterialLibrary } from '../materials/MaterialLibrary';
import type { ShadowField } from '../shadow/ShadowField';
import { LUX_PER_UNIT } from '../sky/SkySystem';
import { ROOT_SIZE, WORLD_X0, WORLD_Z0, type TerrainData } from '../terrain/TerrainData';
import { noiseTexture } from '../util/noise';
import { BUILDING_FRAG, BUILDING_OCC_FRAG, BUILDING_OCC_VERT, BUILDING_SKIRT_VERT, BUILDING_VERT, MAX_PAINTS, MAX_ROOFS, MAX_WALLS } from './town.glsl';
import { fetchRetry } from '../util/net';

/** buildings/meta.json (pipeline/town_mesh.py) */
interface BuildingsMeta {
  level: number;
  pad: number;
  height: { scale: number; offset: number };
  walls: string[];
  roofs: string[];
  styles: string[];
  /** tx, ty, vertices, triangles */
  tiles: [number, number, number, number][];
  count: number;
  inferred: number;
  credit: string;
}

interface BuildingTile {
  key: number;
  x0: number;
  z0: number;
  state: 'loading' | 'ready' | 'error';
  mesh: THREE.Mesh | null;
  occluder: THREE.Mesh | null;
  skirts: THREE.Mesh | null;
  origin: THREE.Vector3;
  /** the walls in plan, world x0, z0, x1, z1 each; those of inferred buildings come last */
  walls: Float32Array | null;
  mappedWalls: number;
  lastWanted: number;
  waiters: (() => void)[];
}

/**
 * How walls and roofs look: a material of the town library and either the colour its mean is
 * moved to (linear RGB) or, for painted walls, the colour of the building itself.
 */
interface Look {
  mat: string;
  colour?: [number, number, number];
  painted?: boolean;
}

export const WALL_LOOK: Record<string, Look> = {
  render: { mat: 'wall_render', painted: true },
  roughcast: { mat: 'wall_roughcast', painted: true },
  granite_rubble: { mat: 'wall_granite_rubble', colour: [0.33, 0.275, 0.225] },
  granite_coursed: { mat: 'wall_granite_coursed', colour: [0.36, 0.295, 0.245] },
  ashlar: { mat: 'wall_ashlar', colour: [0.41, 0.365, 0.31] },
  brick: { mat: 'wall_brick', colour: [0.3, 0.155, 0.105] },
  concrete: { mat: 'concrete', colour: [0.3, 0.29, 0.27] },
  metal: { mat: 'metal_painted', painted: true },
  glass: { mat: 'concrete', colour: [0.3, 0.29, 0.27] },
  wood: { mat: 'wood_planks', painted: true },
};

export const ROOF_LOOK: Record<string, Look> = {
  slate: { mat: 'roof_slate', colour: [0.098, 0.103, 0.114] },
  pantile: { mat: 'roof_pantile', colour: [0.33, 0.14, 0.075] },
  concrete_tile: { mat: 'roof_concrete_tile', colour: [0.2, 0.125, 0.09] },
  corrugated: { mat: 'roof_corrugated', colour: [0.25, 0.255, 0.25] },
  flat: { mat: 'concrete', colour: [0.17, 0.17, 0.165] },
  glass: { mat: 'concrete', colour: [0.3, 0.3, 0.3] },
};

/**
 * The colours Jersey paints its houses (linear RGB): mostly whites and creams, some stronger.
 * A long rendered front in town is drawn as a row of houses, each in one of these.
 */
const PAINTS: [number, number, number][] = [
  [0.8, 0.79, 0.74],
  [0.86, 0.85, 0.8],
  [0.78, 0.74, 0.62],
  [0.82, 0.76, 0.6],
  [0.74, 0.7, 0.62],
  [0.7, 0.72, 0.72],
  [0.84, 0.72, 0.62],
  [0.66, 0.74, 0.78],
  [0.8, 0.8, 0.8],
  [0.72, 0.66, 0.54],
  [0.85, 0.8, 0.66],
  [0.62, 0.68, 0.6],
  [0.76, 0.56, 0.5],
  [0.5, 0.6, 0.68],
  [0.86, 0.8, 0.52],
  [0.56, 0.56, 0.58],
];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Every building on the island, in 512 m tiles of plain walls and roofs (pipeline/town_mesh.py);
 * the facades are drawn by the shader (town.glsl.ts). The same meshes, seen from above, are
 * what buildings cast in the shadow field, and their walls in plan are what a walker bumps into.
 *
 * About four in ten of Jersey's buildings are on the open map. The rest are stood along the
 * streets of built-up land by rule, to give the right density and look; `showInferred` hides
 * those, leaving only what was surveyed.
 */
export class Buildings implements WorldModule {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, triangles: 0 };
  readonly credit: string;
  readonly count: number;
  readonly inferredCount: number;

  private tiles = new Map<number, BuildingTile>();
  private index = new Map<number, number>();
  private tileSize: number;
  private range = 3000;
  private frame = 0;
  private loading = 0;
  private shared: Record<string, THREE.IUniform>;
  private occShared: Record<string, THREE.IUniform>;
  private uRange = { value: new THREE.Vector2() };
  private uCamY = { value: 0 };
  private uNight = { value: new THREE.Vector4() };
  private uShowInferred = { value: 1 };
  private sphere = new THREE.Sphere();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private near: number[] = [];
  private nearAt = new THREE.Vector2(1e9, 1e9);
  private nearDirty = true;

  private constructor(
    app: App,
    private data: TerrainData,
    private meta: BuildingsMeta,
    library: MaterialLibrary,
    private shadows: ShadowField,
  ) {
    this.group.name = 'buildings';
    this.credit = meta.credit;
    this.count = meta.count;
    this.inferredCount = meta.inferred;
    this.tileSize = ROOT_SIZE / 2 ** meta.level;
    for (const [tx, ty, , tris] of meta.tiles) this.index.set(ty * 4096 + tx, tris);

    const table = (names: string[], looks: Record<string, Look>, size: number, fallback: string): [THREE.Vector4[], THREE.Vector4[]] => {
      const A: THREE.Vector4[] = [];
      const B: THREE.Vector4[] = [];
      for (let i = 0; i < size; i++) {
        const look = looks[names[i] ?? fallback] ?? looks[fallback];
        const m = library.byName.get(look.mat) ?? library.info[0];
        const c = look.colour ?? [1, 1, 1];
        A.push(new THREE.Vector4(m.layer, 1 / m.size, m.rough, look.painted ? 1 : 0));
        B.push(new THREE.Vector4(c[0] / Math.max(m.mean[0], 1e-3), c[1] / Math.max(m.mean[1], 1e-3), c[2] / Math.max(m.mean[2], 1e-3), 0));
      }
      return [A, B];
    };
    const [wallA, wallB] = table(meta.walls, WALL_LOOK, MAX_WALLS, 'render');
    const [roofA, roofB] = table(meta.roofs, ROOF_LOOK, MAX_ROOFS, 'slate');
    const span = this.tileSize + 2 * meta.pad;
    const quant = { value: new THREE.Vector4(span / 65535, meta.pad, meta.height.scale, meta.height.offset) };
    this.shared = {
      uKeyDir: G.uKeyDir,
      uKeyColor: G.uKeyColor,
      uAmbientSky: G.uAmbientSky,
      uAmbientGround: G.uAmbientGround,
      uCurvature: G.uCurvature,
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
      uCamY: this.uCamY,
      uMatA: { value: library.albedo },
      uMatN: { value: library.normal },
      uNoise: { value: noiseTexture() },
      uWallA: { value: wallA },
      uWallB: { value: wallB },
      uRoofA: { value: roofA },
      uRoofB: { value: roofB },
      uPaint: { value: Array.from({ length: MAX_PAINTS }, (_, i) => new THREE.Vector3(...PAINTS[i % PAINTS.length])) },
      uNight: this.uNight,
      uRange: this.uRange,
      uQuant: quant,
      uShowInferred: this.uShowInferred,
      ...shadows.uniforms,
    };
    this.occShared = { ...shadows.occUniforms, uQuant: quant, uShowInferred: this.uShowInferred };
    this.setQuality(app.quality);
  }

  /** the materials buildings are made of (their own library: see world.ts) */
  static materialNames(): string[] {
    return [...new Set([...Object.values(WALL_LOOK), ...Object.values(ROOF_LOOK)].map((l) => l.mat))];
  }

  static async create(app: App, data: TerrainData, library: MaterialLibrary, shadows: ShadowField): Promise<Buildings | null> {
    const res = await fetchRetry(`${data.baseUrl}buildings/meta.json`).catch(() => null);
    if (!res || !res.ok) return null;
    const meta = (await res.json()) as BuildingsMeta;
    return new Buildings(app, data, meta, library, shadows);
  }

  /** whether the houses that are not on the map, but stood in by rule, are shown */
  get showInferred(): boolean {
    return this.uShowInferred.value > 0.5;
  }

  set showInferred(on: boolean) {
    if (on === this.showInferred) return;
    this.uShowInferred.value = on ? 1 : 0;
    this.nearDirty = true;
    this.shadows.touch();
  }

  setQuality(q: Quality): void {
    this.range = q.name === 'low' ? 1500 : q.name === 'medium' ? 2600 : q.name === 'high' ? 4000 : 6000;
    this.uRange.value.set(this.range * 0.85, 1 / (this.range * 0.15));
  }

  idle(): boolean {
    return this.loading === 0;
  }

  /** Resolves when the buildings around a spot have arrived (so that nobody is set down inside one). */
  preloadAt(x: number, z: number): Promise<void> {
    const ts = this.tileSize;
    const waits: Promise<void>[] = [];
    const tx = Math.floor((x - WORLD_X0) / ts);
    const ty = Math.floor((z - WORLD_Z0) / ts);
    for (let j = ty - 1; j <= ty + 1; j++) {
      for (let i = tx - 1; i <= tx + 1; i++) {
        const t = this.want(i, j);
        if (t && t.state === 'loading') waits.push(new Promise((res) => t.waiters.push(res)));
      }
    }
    return Promise.all(waits).then(() => undefined);
  }

  /** True when a spot lies inside a building's walls. */
  inside(x: number, z: number): boolean {
    // count the walls crossed going east: an odd number means indoors
    let n = 0;
    const ts = this.tileSize;
    const pad = this.meta.pad;
    for (const t of this.tiles.values()) {
      if (!t.walls || x < t.x0 - pad || z < t.z0 - pad || z > t.z0 + ts + pad || x > t.x0 + ts + pad) continue;
      const w = t.walls;
      const end = (this.showInferred ? w.length / 4 : t.mappedWalls) * 4;
      for (let i = 0; i < end; i += 4) {
        const z0 = w[i + 1];
        const z1 = w[i + 3];
        if (z0 > z === z1 > z) continue;
        if (w[i] + ((z - z0) / (z1 - z0)) * (w[i + 2] - w[i]) > x) n++;
      }
    }
    return (n & 1) === 1;
  }

  /** The nearest spot to (x, z) that is out of doors, searched in widening rings. */
  outside(x: number, z: number, out: THREE.Vector2): boolean {
    out.set(x, z);
    if (!this.inside(x, z)) return true;
    for (let r = 2; r <= 80; r += 2) {
      const n = Math.max(8, Math.round((Math.PI * 2 * r) / 3));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        // (a little clear of the wall, too)
        if (!this.inside(px, pz) && !this.inside(px + Math.sin(a) * 0.8, pz + Math.cos(a) * 0.8)) {
          out.set(px + Math.sin(a) * 0.8, pz + Math.cos(a) * 0.8);
          return true;
        }
      }
    }
    return false;
  }

  /** Keep a walker out of the walls around them. */
  collide(x: number, z: number, _y: number, r: number, out: THREE.Vector2): void {
    if (this.nearDirty || Math.abs(x - this.nearAt.x) > 3 || Math.abs(z - this.nearAt.y) > 3) this.gather(x, z);
    const w = this.near;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < w.length; i += 4) {
        const ax = w[i];
        const az = w[i + 1];
        const ex = w[i + 2] - ax;
        const ez = w[i + 3] - az;
        const len2 = ex * ex + ez * ez;
        const s = len2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
        const dx = x - (ax + ex * s);
        const dz = z - (az + ez * s);
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 1e-10) {
          const d = Math.sqrt(d2);
          x += (dx / d) * (r - d);
          z += (dz / d) * (r - d);
        }
      }
    }
    out.set(x, z);
  }

  update(app: App): void {
    this.frame++;
    const cam = app.camera.position;
    this.uCamY.value = cam.y;
    if (this.frame % 6 === 4) this.stream(cam);
    this.pv.multiplyMatrices(app.camera.projectionMatrix, app.camera.matrixWorldInverse);
    const reversed = (app.camera as unknown as { reversedDepth?: boolean }).reversedDepth === true;
    this.frustum.setFromProjectionMatrix(this.pv, THREE.WebGLCoordinateSystem, reversed);
    const ts = this.tileSize;
    const pad = this.meta.pad;
    let tris = 0;
    for (const t of this.tiles.values()) {
      if (!t.mesh) continue;
      const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + ts));
      const dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + ts));
      this.sphere.center.set(t.x0 + ts / 2, 60, t.z0 + ts / 2);
      this.sphere.radius = ts * 0.75 + pad + 100;
      const vis = Math.hypot(dx, dz) < this.range + pad && this.frustum.intersectsSphere(this.sphere);
      t.mesh.visible = vis;
      if (!vis) continue;
      t.origin.set(t.x0 - cam.x, -cam.y, t.z0 - cam.z);
      tris += this.index.get(t.key) ?? 0;
    }
    this.stats.tiles = this.tiles.size;
    this.stats.triangles = tris;

    // lights in the windows: on as the day fades, and fewer as the night goes on
    const sunAlt = (Math.asin(Math.min(1, Math.max(-1, G.uSunDir.value.y))) * 180) / Math.PI;
    const dusk = 1 - smooth(-5, 3, sunAlt);
    const p = app.clock.localParts();
    const hour = p.hour + p.minute / 60;
    const evening = hour >= 12 ? 0.5 - 0.42 * smooth(22, 24.5, hour) : 0.08 - 0.05 * smooth(0, 2, hour) + 0.3 * smooth(5.5, 7.5, hour);
    const shops = hour >= 12 ? 0.75 - 0.5 * smooth(18.5, 23, hour) : 0.25 + 0.5 * smooth(7, 9, hour);
    const unit = G.uExposure.value / LUX_PER_UNIT;
    // (a white wall in a lit room is some 15 cd/m2 seen through the window; in a shop, more)
    const shopsLit = dusk * shops + (1 - dusk) * 0.85 * smooth(8, 9, hour) * (1 - smooth(17.5, 18.5, hour));
    G.uShopsLit.value = shopsLit;
    this.uNight.value.set(dusk * evening, 15 * unit, shopsLit, 24 * unit);
  }

  private want(tx: number, ty: number): BuildingTile | null {
    const key = ty * 4096 + tx;
    if (!this.index.has(key)) return null;
    let t = this.tiles.get(key);
    if (!t) {
      const ts = this.tileSize;
      t = { key, x0: WORLD_X0 + tx * ts, z0: WORLD_Z0 + ty * ts, state: 'loading', mesh: null, occluder: null, skirts: null, origin: new THREE.Vector3(), walls: null, mappedWalls: 0, lastWanted: this.frame, waiters: [] };
      this.tiles.set(key, t);
      this.load(t, tx, ty);
    }
    t.lastWanted = this.frame;
    return t;
  }

  private stream(cam: THREE.Vector3): void {
    const ts = this.tileSize;
    const reach = this.range + this.meta.pad;
    const tx0 = Math.floor((cam.x - reach - WORLD_X0) / ts);
    const tx1 = Math.floor((cam.x + reach - WORLD_X0) / ts);
    const ty0 = Math.floor((cam.z - reach - WORLD_Z0) / ts);
    const ty1 = Math.floor((cam.z + reach - WORLD_Z0) / ts);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const x0 = WORLD_X0 + tx * ts;
        const z0 = WORLD_Z0 + ty * ts;
        const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + ts));
        const dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + ts));
        if (Math.hypot(dx, dz) <= reach) this.want(tx, ty);
      }
    }
    for (const [key, t] of this.tiles) {
      if (t.state === 'loading' || this.frame - t.lastWanted < 300) continue;
      if (t.mesh) {
        this.group.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
      }
      if (t.occluder) {
        this.shadows.solids.remove(t.occluder);
        (t.occluder.material as THREE.Material).dispose();
        this.shadows.touch();
      }
      if (t.skirts) {
        this.shadows.solids.remove(t.skirts);
        t.skirts.geometry.dispose();
        (t.skirts.material as THREE.Material).dispose();
      }
      this.tiles.delete(key);
      this.nearDirty = true;
    }
  }

  private load(t: BuildingTile, tx: number, ty: number): void {
    this.loading++;
    const ts = this.tileSize;
    const cx = t.x0 + ts / 2;
    const cz = t.z0 + ts / 2;
    const priority = (): number => Math.hypot(cx - this.data.camX, cz - this.data.camZ) * 0.5 + 30;
    void this.data.workers
      .request(`${this.data.baseUrl}buildings/${tx}_${ty}.bin`, 'building', priority)
      .then((r) => {
        const bytes = r.data as Uint8Array | undefined;
        if (!r.ok || !bytes || bytes.length < 20 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'JBD1') throw new Error(r.error ?? 'not a building tile');
        this.install(t, bytes, r.edges);
      })
      .catch((err) => {
        console.warn('building tile failed', tx, ty, err);
        t.state = 'error';
      })
      .finally(() => {
        this.loading--;
        for (const w of t.waiters) w();
        t.waiters.length = 0;
      });
  }

  private install(t: BuildingTile, bytes: Uint8Array, edges?: Uint16Array): void {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const nv = dv.getUint32(4, true);
    const ni = dv.getUint32(8, true);
    const nw = dv.getUint32(12, true);
    const nInferred = dv.getUint32(16, true);
    const vAt = 20;
    const iAt = vAt + nv * 20;
    const wAt = iAt + ni * 4;
    if (nv === 0 || bytes.length < wAt + nw * 8) throw new Error('short building tile');
    // (little-endian, like every machine a browser runs on; the offsets are multiples of four)
    const base = bytes.byteOffset;
    const aligned = base % 4 === 0;
    const buf = aligned ? bytes.buffer : bytes.slice().buffer;
    const off = aligned ? base : 0;
    const codes = new Uint16Array(buf, off + vAt, nv * 10);
    const idx32 = new Uint32Array(buf, off + iAt, ni);
    const index = nv <= 65535 ? Uint16Array.from(idx32) : idx32;
    const wq = new Uint16Array(buf, off + wAt, nw * 4);

    const ts = this.tileSize;
    const pad = this.meta.pad;
    const k = (ts + 2 * pad) / 65535;
    const walls = new Float32Array(nw * 4);
    for (let i = 0; i < nw * 4; i += 2) {
      walls[i] = t.x0 + wq[i] * k - pad;
      walls[i + 1] = t.z0 + wq[i + 1] * k - pad;
    }
    t.walls = walls;
    t.mappedWalls = nw - nInferred;

    const ib = new THREE.InterleavedBuffer(codes, 10);
    const g = new THREE.BufferGeometry();
    g.setAttribute('aP', new THREE.InterleavedBufferAttribute(ib, 4, 0));
    g.setAttribute('aQ', new THREE.InterleavedBufferAttribute(ib, 4, 4));
    g.setAttribute('aR', new THREE.InterleavedBufferAttribute(ib, 2, 8));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.x0 + ts / 2, 50, t.z0 + ts / 2), ts);
    const mat = new THREE.ShaderMaterial({
      vertexShader: BUILDING_VERT,
      fragmentShader: BUILDING_FRAG,
      uniforms: { ...this.shared, uOriginRel: { value: t.origin } },
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.group.add(mesh);
    t.mesh = mesh;

    // the same roofs, from above, for the shadow field ...
    const occUniforms = { ...this.occShared, uTileOrigin: { value: new THREE.Vector2(t.x0, t.z0) } };
    const occMaterial = (vertexShader: string): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: BUILDING_OCC_FRAG,
        uniforms: occUniforms,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        toneMapped: false,
      });
    const rect = [t.x0 - pad, t.z0 - pad, t.x0 + ts + pad, t.z0 + ts + pad];
    const occ = new THREE.Mesh(g, occMaterial(BUILDING_OCC_VERT));
    occ.frustumCulled = false;
    occ.matrixAutoUpdate = false;
    occ.userData.rect = rect;
    this.shadows.solids.add(occ);
    t.occluder = occ;
    // ... and the shadows their edges throw: one sheet per edge, drawn as instances of a square
    if (edges && edges.length >= 8) {
      const sg = new THREE.InstancedBufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
      sg.setIndex([0, 1, 2, 2, 1, 3]);
      const eb = new THREE.InstancedInterleavedBuffer(edges, 8);
      sg.setAttribute('aE0', new THREE.InterleavedBufferAttribute(eb, 4, 0));
      sg.setAttribute('aE1', new THREE.InterleavedBufferAttribute(eb, 4, 4));
      sg.instanceCount = edges.length / 8;
      const skirts = new THREE.Mesh(sg, occMaterial(BUILDING_SKIRT_VERT));
      skirts.frustumCulled = false;
      skirts.matrixAutoUpdate = false;
      skirts.userData.rect = rect;
      skirts.userData.skirt = true;
      this.shadows.solids.add(skirts);
      t.skirts = skirts;
    }
    t.state = 'ready';
    this.nearDirty = true;
    this.shadows.touch();
  }

  /** The walls within a few strides of the walker. */
  private gather(x: number, z: number): void {
    this.nearDirty = false;
    this.nearAt.set(x, z);
    const out = this.near;
    out.length = 0;
    const reach = 9;
    const ts = this.tileSize;
    const pad = this.meta.pad;
    for (const t of this.tiles.values()) {
      if (!t.walls || x < t.x0 - pad || z < t.z0 - pad || x > t.x0 + ts + pad || z > t.z0 + ts + pad) continue;
      const w = t.walls;
      const end = (this.showInferred ? w.length / 4 : t.mappedWalls) * 4;
      for (let i = 0; i < end; i += 4) {
        if (Math.min(w[i], w[i + 2]) > x + reach || Math.max(w[i], w[i + 2]) < x - reach || Math.min(w[i + 1], w[i + 3]) > z + reach || Math.max(w[i + 1], w[i + 3]) < z - reach) continue;
        out.push(w[i], w[i + 1], w[i + 2], w[i + 3]);
      }
    }
  }
}
