import * as THREE from 'three';
import { G } from '../core/globals';
import type { App, WorldModule } from '../core/App';
import type { Quality } from '../core/quality';
import type { MaterialLibrary } from '../materials/MaterialLibrary';
import type { ShadowField } from '../shadow/ShadowField';
import { ROOT_SIZE, WORLD_X0, WORLD_Z0, type TerrainData } from '../terrain/TerrainData';
import { noiseTexture } from '../util/noise';
import { MAX_SURFACES, ROAD_FRAG, ROAD_VERT } from './town.glsl';
import { fetchRetry } from '../util/net';

/** roads/meta.json (pipeline/town_mesh.py) */
interface RoadsMeta {
  level: number;
  pad: number;
  vWrap: number;
  kerb: number;
  surfaces: string[];
  height: { scale: number; offset: number };
  flags: Record<string, number>;
  tiles: [number, number, number][];
  quads: number;
  credit: string;
}

interface RoadTile {
  key: number;
  x0: number;
  z0: number;
  state: 'loading' | 'ready' | 'error';
  /** what lies on the ground, painted over the terrain */
  flat: THREE.Mesh | null;
  /** bridge decks */
  solid: THREE.Mesh | null;
  origin: THREE.Vector3;
  lastWanted: number;
}

/**
 * How each road surface looks: a material of the library, the colour its mean is moved to
 * (linear RGB), and whether its pattern runs with the road (slabs, setts, boards) or simply
 * lies on the ground (tarmac, gravel).
 */
interface SurfaceLook {
  mat: string;
  colour: [number, number, number];
  along?: boolean;
  rough?: number;
}

export const SURFACE_LOOK: Record<string, SurfaceLook> = {
  asphalt: { mat: 'asphalt', colour: [0.105, 0.103, 0.1], rough: 0.82 },
  concrete: { mat: 'concrete', colour: [0.3, 0.29, 0.27], rough: 0.8 },
  paving: { mat: 'paving', colour: [0.27, 0.255, 0.235], along: true, rough: 0.85 },
  setts: { mat: 'setts', colour: [0.24, 0.215, 0.19], along: true, rough: 0.7 },
  gravel: { mat: 'gravel', colour: [0.27, 0.24, 0.2], rough: 0.9 },
  dirt: { mat: 'dirt', colour: [0.19, 0.15, 0.105], rough: 0.95 },
  kerb: { mat: 'concrete', colour: [0.36, 0.33, 0.31], along: true, rough: 0.75 },
  paint_white: { mat: 'asphalt', colour: [0.58, 0.58, 0.55], rough: 0.6 },
  paint_yellow: { mat: 'asphalt', colour: [0.56, 0.38, 0.045], rough: 0.6 },
  deck: { mat: 'wood_planks', colour: [0.23, 0.2, 0.16], along: true, rough: 0.85 },
};

const UV_PERIOD = 640;

/**
 * Every road, lane, pavement and footpath on the island, as ribbons of quads in 512 m tiles
 * (pipeline/town_mesh.py). Widths, surfaces and markings were decided when the tiles were
 * built; here they are streamed in around the viewer and drawn. A tile is one draw call, plus
 * one more if it has a bridge.
 */
export class Roads implements WorldModule {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, quads: 0 };
  readonly credit: string;

  private decals = new THREE.Group();
  private solids = new THREE.Group();
  private tiles = new Map<number, RoadTile>();
  private index = new Map<number, number>();
  private tileSize: number;
  private range = 1600;
  private frame = 0;
  private loading = 0;
  private shared: Record<string, THREE.IUniform>;
  private uRange = { value: new THREE.Vector2() };
  private uUvOff = { value: new THREE.Vector2() };
  private uCamY = { value: 0 };
  private sphere = new THREE.Sphere();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();

  private constructor(
    app: App,
    private data: TerrainData,
    private meta: RoadsMeta,
    library: MaterialLibrary,
    shadows: ShadowField,
  ) {
    this.group.name = 'roads';
    this.credit = meta.credit;
    // straight after the terrain, before anything that stands on it (see ROAD_VERT)
    this.decals.renderOrder = -2;
    this.group.add(this.decals, this.solids);
    this.tileSize = ROOT_SIZE / 2 ** meta.level;
    for (const [tx, ty, n] of meta.tiles) this.index.set(ty * 4096 + tx, n);

    const A: THREE.Vector4[] = [];
    const B: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_SURFACES; i++) {
      const look = SURFACE_LOOK[meta.surfaces[i] ?? 'asphalt'] ?? SURFACE_LOOK.asphalt;
      const m = library.byName.get(look.mat) ?? library.info[0];
      A.push(new THREE.Vector4(m.layer, 1 / m.size, look.rough ?? m.rough, look.along ? 1 : 0));
      B.push(new THREE.Vector4(look.colour[0] / Math.max(m.mean[0], 1e-3), look.colour[1] / Math.max(m.mean[1], 1e-3), look.colour[2] / Math.max(m.mean[2], 1e-3), 0));
    }
    const span = this.tileSize + 2 * meta.pad;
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
      uSurfA: { value: A },
      uSurfB: { value: B },
      uUvOff: this.uUvOff,
      uRange: this.uRange,
      uQuant: { value: new THREE.Vector4(span / 65535, meta.pad, meta.height.scale, meta.height.offset) },
      ...shadows.uniforms,
    };
    this.setQuality(app.quality);
  }

  /** the materials the roads need from the shared library */
  static materialNames(): string[] {
    return [...new Set(Object.values(SURFACE_LOOK).map((l) => l.mat))];
  }

  static async create(app: App, data: TerrainData, library: MaterialLibrary, shadows: ShadowField): Promise<Roads | null> {
    const res = await fetchRetry(`${data.baseUrl}roads/meta.json`).catch(() => null);
    if (!res || !res.ok) return null;
    const meta = (await res.json()) as RoadsMeta;
    return new Roads(app, data, meta, library, shadows);
  }

  setQuality(q: Quality): void {
    this.range = q.name === 'low' ? 900 : q.name === 'medium' ? 1500 : q.name === 'high' ? 2200 : 3000;
    this.uRange.value.set(this.range * 0.8, 1 / (this.range * 0.2));
  }

  idle(): boolean {
    return this.loading === 0;
  }

  update(app: App): void {
    this.frame++;
    const cam = app.camera.position;
    this.uCamY.value = cam.y;
    this.uUvOff.value.set(((cam.x % UV_PERIOD) + UV_PERIOD) % UV_PERIOD, ((cam.z % UV_PERIOD) + UV_PERIOD) % UV_PERIOD);
    if (this.frame % 6 === 2) this.stream(cam);
    this.pv.multiplyMatrices(app.camera.projectionMatrix, app.camera.matrixWorldInverse);
    const reversed = (app.camera as unknown as { reversedDepth?: boolean }).reversedDepth === true;
    this.frustum.setFromProjectionMatrix(this.pv, THREE.WebGLCoordinateSystem, reversed);
    const ts = this.tileSize;
    const pad = this.meta.pad;
    let quads = 0;
    for (const t of this.tiles.values()) {
      if (!t.flat) continue;
      const dx = Math.max(t.x0 - pad - cam.x, 0, cam.x - (t.x0 + ts + pad));
      const dz = Math.max(t.z0 - pad - cam.z, 0, cam.z - (t.z0 + ts + pad));
      this.sphere.center.set(t.x0 + ts / 2, cam.y < 400 ? 60 : 0, t.z0 + ts / 2);
      this.sphere.radius = ts * 0.75 + pad + 160;
      const vis = Math.hypot(dx, dz) < this.range && this.frustum.intersectsSphere(this.sphere);
      t.flat.visible = vis;
      if (t.solid) t.solid.visible = vis;
      if (!vis) continue;
      t.origin.set(t.x0 - cam.x, -cam.y, t.z0 - cam.z);
      quads += this.index.get(t.key) ?? 0;
    }
    this.stats.tiles = this.tiles.size;
    this.stats.quads = quads;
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
        const key = ty * 4096 + tx;
        if (!this.index.has(key)) continue;
        let t = this.tiles.get(key);
        if (!t) {
          t = { key, x0: WORLD_X0 + tx * ts, z0: WORLD_Z0 + ty * ts, state: 'loading', flat: null, solid: null, origin: new THREE.Vector3(), lastWanted: this.frame };
          this.tiles.set(key, t);
          this.load(t, tx, ty);
        }
        t.lastWanted = this.frame;
      }
    }
    for (const [key, t] of this.tiles) {
      if (t.state === 'loading' || this.frame - t.lastWanted < 300) continue;
      for (const m of [t.flat, t.solid]) {
        if (!m) continue;
        m.parent?.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      this.tiles.delete(key);
    }
  }

  private load(t: RoadTile, tx: number, ty: number): void {
    this.loading++;
    const ts = this.tileSize;
    const cx = t.x0 + ts / 2;
    const cz = t.z0 + ts / 2;
    const priority = (): number => Math.hypot(cx - this.data.camX, cz - this.data.camZ) * 0.5 + 20;
    void this.data.workers
      .request(`${this.data.baseUrl}roads/${tx}_${ty}.bin`, 'bytes', priority)
      .then((r) => {
        const bytes = r.data as Uint8Array | undefined;
        if (!r.ok || !bytes || bytes.length < 12 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'JRD2') throw new Error(r.error ?? 'not a road tile');
        this.install(t, bytes);
      })
      .catch((err) => {
        console.warn('road tile failed', tx, ty, err);
        t.state = 'error';
      })
      .finally(() => {
        this.loading--;
      });
  }

  private install(t: RoadTile, bytes: Uint8Array): void {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const nq = dv.getUint32(4, true);
    const ns = Math.min(nq, dv.getUint32(8, true));
    if (nq === 0 || bytes.length < 12 + nq * 64) throw new Error('short road tile');
    // (the file is little-endian, like every machine a browser runs on)
    const at = bytes.byteOffset + 12;
    const codes = at % 2 === 0 ? new Uint16Array(bytes.buffer, at, nq * 32) : new Uint16Array(bytes.slice(12, 12 + nq * 64).buffer);

    // one normal per quad: the surface is close to flat, and its faces are small
    const ts = this.tileSize;
    const k = (ts + 2 * this.meta.pad) / 65535;
    const hs = this.meta.height.scale;
    const normals = new Int8Array(nq * 16);
    for (let q = 0; q < nq; q++) {
      const o = q * 32;
      const ax = (codes[o + 8] - codes[o]) * k;
      const az = (codes[o + 9] - codes[o + 1]) * k;
      const ay = (codes[o + 10] - codes[o + 2]) * hs;
      const bx = (codes[o + 16] - codes[o]) * k;
      const bz = (codes[o + 17] - codes[o + 1]) * k;
      const by = (codes[o + 18] - codes[o + 2]) * hs;
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-9) {
        nx /= len;
        ny /= len;
        nz /= len;
      } else {
        nx = 0;
        ny = 1;
        nz = 0;
      }
      for (let c = 0; c < 4; c++) {
        normals[q * 16 + c * 4] = Math.round(nx * 127);
        normals[q * 16 + c * 4 + 1] = Math.round(ny * 127);
        normals[q * 16 + c * 4 + 2] = Math.round(nz * 127);
      }
    }
    const index = nq * 4 > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6);
    for (let q = 0; q < nq; q++) {
      const v = q * 4;
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], q * 6);
    }

    const ib = new THREE.InterleavedBuffer(codes, 8);
    const aA = new THREE.InterleavedBufferAttribute(ib, 4, 0);
    const aB = new THREE.InterleavedBufferAttribute(ib, 4, 4);
    const aN = new THREE.BufferAttribute(normals, 4, true);
    const ia = new THREE.BufferAttribute(index, 1);
    const centre = new THREE.Vector3(t.x0 + ts / 2, 50, t.z0 + ts / 2);
    const make = (first: number, count: number, solid: boolean): THREE.Mesh => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('aA', aA);
      g.setAttribute('aB', aB);
      g.setAttribute('aN', aN);
      g.setIndex(ia);
      g.setDrawRange(first * 6, count * 6);
      g.boundingSphere = new THREE.Sphere(centre, ts);
      // one material per tile (its own origin), all sharing the other uniforms and one program
      const mat = new THREE.ShaderMaterial({
        vertexShader: ROAD_VERT,
        fragmentShader: ROAD_FRAG,
        uniforms: { ...this.shared, uOriginRel: { value: t.origin } },
        defines: solid ? { SOLID: 1 } : {},
        side: solid ? THREE.DoubleSide : THREE.FrontSide,
      });
      if (!solid) {
        mat.depthWrite = false;
        mat.blending = THREE.CustomBlending;
        mat.blendEquation = THREE.AddEquation;
        mat.blendSrc = THREE.SrcAlphaFactor;
        mat.blendDst = THREE.OneMinusSrcAlphaFactor;
        mat.blendSrcAlpha = THREE.ZeroFactor;
        mat.blendDstAlpha = THREE.OneFactor;
      }
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      return mesh;
    };
    t.flat = make(0, nq - ns, false);
    this.decals.add(t.flat);
    if (ns > 0) {
      t.solid = make(nq - ns, ns, true);
      this.solids.add(t.solid);
    }
    t.state = 'ready';
  }
}
