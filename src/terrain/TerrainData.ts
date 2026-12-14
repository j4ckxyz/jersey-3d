import * as THREE from 'three';
import { TileWorkers } from '../util/TileWorkers';
import { ROOT, WORLD_ORIGIN } from '../geo/projection';
import { fetchRetry } from '../util/net';

export interface TerrainMeta {
  root: { e0: number; n0: number; size: number };
  tilePx: number;
  apron?: number;
  maxLevel: number;
  height: { scale: number; offset: number };
  overview: { px: number };
  tiles: Record<string, [number, number][]>;
  tides: { msl: number; mhws: number; mhwn: number; mlwn: number; mlws: number; lat: number; hat: number };
}

/** surface/meta.json: land-cover classes and the satellite ground-colour map (pipeline/build_surface.py) */
export interface SurfaceMeta {
  classes: string[];
  classTiles: Record<string, [number, number][]>;
  classMean: Record<string, [number, number, number]>;
  albedo: { file: string; e0: number; n1: number; metresPerPixel: number; width: number; height: number };
  credit: string;
}

export interface HTile {
  level: number;
  tx: number;
  ty: number;
  /** world rect: min x, min z, size */
  x0: number;
  z0: number;
  size: number;
  state: 'loading' | 'ready' | 'error';
  done: Promise<void>;
  data: Uint16Array | null;
  /** R16UI heights, read with texelFetch in the vertex shader */
  heightTex: THREE.DataTexture | null;
  /** RG16F slopes (dh/dx, dh/dz) for per-pixel normals */
  slopeTex: THREE.DataTexture | null;
  /** land-cover class of every sample (R8UI), where the surface data has this tile */
  classData: Uint8Array | null;
  classTex: THREE.DataTexture | null;
  minmax: Float32Array | null;
  min: number;
  max: number;
  lastUsed: number;
}

export const WORLD_X0 = ROOT.e0 - WORLD_ORIGIN.e; // -14000
export const WORLD_Z0 = WORLD_ORIGIN.n - (ROOT.n0 + ROOT.size); // -14768
export const ROOT_SIZE = ROOT.size;

/** samples per tile edge (the shared edge sample included) */
export const SAMPLES = 257;
const BLOCKS = 8;

function key(level: number, tx: number, ty: number): number {
  return level * 16777216 + ty * 4096 + tx;
}

/**
 * Streams the height quadtree. Every loaded tile keeps its samples on the CPU (for walking and
 * object placement) and as two GPU textures: exact u16 heights for the vertex shader and a
 * mip-mapped slope map for shading.
 */
export class TerrainData {
  readonly tiles = new Map<number, HTile>();
  readonly workers = new TileWorkers();
  frame = 0;
  maxTiles = 220;
  anisotropy = 4;
  /** camera position used to prioritise loads */
  camX = 0;
  camZ = 0;
  /** coarsest level that has land-cover tiles (Infinity without surface data) */
  readonly minClassLevel: number;
  private exists: Set<number>[] = [];
  private classExists: Set<number>[] = [];
  private lastHit: HTile | null = null;

  private constructor(
    readonly baseUrl: string,
    readonly meta: TerrainMeta,
    readonly surface: SurfaceMeta | null,
  ) {
    let minClass = Infinity;
    for (let l = 0; l <= meta.maxLevel; l++) {
      const s = new Set<number>();
      for (const [tx, ty] of meta.tiles[String(l)] ?? []) s.add(ty * 4096 + tx);
      this.exists.push(s);
      const c = new Set<number>();
      for (const [tx, ty] of surface?.classTiles[String(l)] ?? []) c.add(ty * 4096 + tx);
      this.classExists.push(c);
      if (c.size && l < minClass) minClass = l;
    }
    this.minClassLevel = minClass;
  }

  /** @param baseUrl the site's data directory; made absolute because workers resolve URLs against their own script */
  static async load(baseUrl: string): Promise<TerrainData> {
    const abs = new URL(baseUrl, document.baseURI).href;
    const res = await fetchRetry(`${abs}terrain/meta.json`);
    if (!res.ok) throw new Error(`terrain meta: HTTP ${res.status}`);
    const meta = (await res.json()) as TerrainMeta;
    // surface data is optional: without it the ground is drawn in plain colours
    const sres = await fetchRetry(`${abs}surface/meta.json`).catch(() => null);
    const surface = sres && sres.ok ? ((await sres.json()) as SurfaceMeta) : null;
    const d = new TerrainData(abs, meta, surface);
    // the root tile is the fallback for everything, so make sure it is in before we start
    await d.start(0, 0, 0).done;
    if (d.tiles.get(key(0, 0, 0))!.state !== 'ready') throw new Error('root terrain tile failed to load');
    return d;
  }

  get maxLevel(): number {
    return this.meta.maxLevel;
  }

  has(level: number, tx: number, ty: number): boolean {
    if (level < 0 || level > this.meta.maxLevel) return false;
    return this.exists[level].has(ty * 4096 + tx);
  }

  /** Tile if it is ready; otherwise starts loading it (when it exists) and returns null. */
  get(level: number, tx: number, ty: number): HTile | null {
    let t = this.tiles.get(key(level, tx, ty));
    if (!t) {
      if (!this.has(level, tx, ty)) return null;
      t = this.start(level, tx, ty);
    }
    t.lastUsed = this.frame;
    return t.state === 'ready' ? t : null;
  }

  /** True while the tile exists and is still on its way. */
  loading(level: number, tx: number, ty: number): boolean {
    const t = this.tiles.get(key(level, tx, ty));
    return !!t && t.state === 'loading';
  }

  /** Resolves when every level of detail at a world position has streamed in. */
  async preloadAt(x: number, z: number): Promise<void> {
    const waits: Promise<void>[] = [];
    for (let l = 0; l <= this.meta.maxLevel; l++) {
      const n = 2 ** l;
      const size = ROOT_SIZE / n;
      const tx = Math.floor((x - WORLD_X0) / size);
      const ty = Math.floor((z - WORLD_Z0) / size);
      if (!this.has(l, tx, ty)) continue;
      const t = this.tiles.get(key(l, tx, ty)) ?? this.start(l, tx, ty);
      t.lastUsed = this.frame;
      waits.push(t.done);
    }
    await Promise.all(waits);
  }

  private start(level: number, tx: number, ty: number): HTile {
    const size = ROOT_SIZE / 2 ** level;
    const t: HTile = {
      level,
      tx,
      ty,
      x0: WORLD_X0 + tx * size,
      z0: WORLD_Z0 + ty * size,
      size,
      state: 'loading',
      done: Promise.resolve(),
      data: null,
      heightTex: null,
      slopeTex: null,
      classData: null,
      classTex: null,
      minmax: null,
      min: -60,
      max: 140,
      lastUsed: this.frame,
    };
    this.tiles.set(key(level, tx, ty), t);
    const cx = t.x0 + size / 2;
    const cz = t.z0 + size / 2;
    // nearest first, and coarse before fine at equal distance (coarse tiles unblock the fine ones)
    const priority = () => Math.max(Math.abs(cx - this.camX), Math.abs(cz - this.camZ)) - size * 0.5 + level * 30;
    const classes = this.classExists[level].has(ty * 4096 + tx)
      ? this.workers.request(`${this.baseUrl}surface/c/${level}/${tx}_${ty}.jrt`, 'raw', priority).then((r) => {
          if (!r.ok || !r.data || r.width !== SAMPLES || r.height !== SAMPLES) {
            console.warn('surface tile failed', level, tx, ty, r.error ?? 'unexpected size');
            return;
          }
          t.classData = r.data as Uint8Array;
          const ct = new THREE.DataTexture(t.classData, SAMPLES, SAMPLES, THREE.RedIntegerFormat, THREE.UnsignedByteType);
          ct.internalFormat = 'R8UI';
          ct.minFilter = THREE.NearestFilter;
          ct.magFilter = THREE.NearestFilter;
          ct.generateMipmaps = false;
          ct.unpackAlignment = 1;
          ct.needsUpdate = true;
          t.classTex = ct;
        })
      : Promise.resolve();
    const heights = this.workers
      .request(`${this.baseUrl}terrain/h/${level}/${tx}_${ty}.jrt`, 'height', priority, size / (SAMPLES - 1), this.meta.apron ?? 0)
      .then((r) => {
        if (!r.ok || !r.data || !r.slopes || !r.minmax || r.width !== SAMPLES || r.height !== SAMPLES) {
          console.warn('terrain tile failed', level, tx, ty, r.error ?? 'unexpected size');
          return false;
        }
        t.data = r.data as Uint16Array;
        const ht = new THREE.DataTexture(t.data, SAMPLES, SAMPLES, THREE.RedIntegerFormat, THREE.UnsignedShortType);
        ht.internalFormat = 'R16UI';
        ht.minFilter = THREE.NearestFilter;
        ht.magFilter = THREE.NearestFilter;
        ht.generateMipmaps = false;
        ht.unpackAlignment = 2;
        ht.needsUpdate = true;
        t.heightTex = ht;
        const st = new THREE.DataTexture(r.slopes, SAMPLES, SAMPLES, THREE.RGFormat, THREE.HalfFloatType);
        st.minFilter = THREE.LinearMipmapLinearFilter;
        st.magFilter = THREE.LinearFilter;
        st.generateMipmaps = true;
        st.anisotropy = this.anisotropy;
        st.wrapS = THREE.ClampToEdgeWrapping;
        st.wrapT = THREE.ClampToEdgeWrapping;
        st.colorSpace = THREE.NoColorSpace;
        st.needsUpdate = true;
        t.slopeTex = st;
        t.minmax = r.minmax;
        let mn = Infinity;
        let mx = -Infinity;
        for (let i = 0; i < r.minmax.length; i += 2) {
          if (r.minmax[i] < mn) mn = r.minmax[i];
          if (r.minmax[i + 1] > mx) mx = r.minmax[i + 1];
        }
        t.min = mn;
        t.max = mx;
        return true;
      });
    // a tile appears once everything it is drawn with has arrived
    t.done = Promise.all([heights, classes]).then(([ok]) => {
      t.state = ok ? 'ready' : 'error';
    });
    return t;
  }

  /**
   * The whole map as one 32 m height texture (R16F, metres, linearly filterable): used for water
   * depth and anything else that needs the lie of the land far from the viewer.
   */
  async loadOverview(): Promise<THREE.DataTexture> {
    const r = await this.workers.request(`${this.baseUrl}terrain/overview.jrt`, 'half', () => -1e9);
    if (!r.ok || !r.data || !r.width || !r.height) throw new Error(`terrain overview: ${r.error ?? 'failed'}`);
    const t = new THREE.DataTexture(r.data, r.width, r.height, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.unpackAlignment = 2;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  }

  /** Height range (metres) of a world rect inside a ready tile. */
  rangeIn(t: HTile, x0: number, z0: number, size: number, out: { min: number; max: number }): void {
    const mm = t.minmax;
    if (!mm) {
      out.min = t.min;
      out.max = t.max;
      return;
    }
    const bs = t.size / BLOCKS;
    const bx0 = Math.max(0, Math.min(BLOCKS - 1, Math.floor((x0 - t.x0) / bs)));
    const bx1 = Math.max(0, Math.min(BLOCKS - 1, Math.ceil((x0 + size - t.x0) / bs) - 1));
    const by0 = Math.max(0, Math.min(BLOCKS - 1, Math.floor((z0 - t.z0) / bs)));
    const by1 = Math.max(0, Math.min(BLOCKS - 1, Math.ceil((z0 + size - t.z0) / bs) - 1));
    let mn = Infinity;
    let mx = -Infinity;
    for (let by = by0; by <= by1; by++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const i = (by * BLOCKS + bx) * 2;
        if (mm[i] < mn) mn = mm[i];
        if (mm[i + 1] > mx) mx = mm[i + 1];
      }
    }
    out.min = mn;
    out.max = mx;
  }

  /** Finest ready tile covering a world position. */
  tileAt(x: number, z: number): HTile | null {
    if (x < WORLD_X0 || z < WORLD_Z0 || x > WORLD_X0 + ROOT_SIZE || z > WORLD_Z0 + ROOT_SIZE) return null;
    const c = this.lastHit;
    if (c && c.state === 'ready' && c.level === this.meta.maxLevel && x >= c.x0 && z >= c.z0 && x <= c.x0 + c.size && z <= c.z0 + c.size) return c;
    for (let l = this.meta.maxLevel; l >= 0; l--) {
      const n = 2 ** l;
      const size = ROOT_SIZE / n;
      const tx = Math.min(n - 1, Math.floor((x - WORLD_X0) / size));
      const ty = Math.min(n - 1, Math.floor((z - WORLD_Z0) / size));
      const t = this.tiles.get(key(l, tx, ty));
      if (t && t.state === 'ready') {
        this.lastHit = t;
        return t;
      }
    }
    return null;
  }

  /** Terrain height at a world position from the finest loaded tile, or null outside the map. */
  heightAt(x: number, z: number): number | null {
    const t = this.tileAt(x, z);
    if (!t) return null;
    const d = t.data!;
    const fx = ((x - t.x0) / t.size) * (SAMPLES - 1);
    const fz = ((z - t.z0) / t.size) * (SAMPLES - 1);
    const ix = Math.min(SAMPLES - 2, Math.max(0, Math.floor(fx)));
    const iz = Math.min(SAMPLES - 2, Math.max(0, Math.floor(fz)));
    const ax = fx - ix;
    const az = fz - iz;
    const i = iz * SAMPLES + ix;
    const h = (d[i] * (1 - ax) + d[i + 1] * ax) * (1 - az) + (d[i + SAMPLES] * (1 - ax) + d[i + SAMPLES + 1] * ax) * az;
    return h * this.meta.height.scale + this.meta.height.offset;
  }

  /** Land-cover class index at a world position (nearest sample of the finest loaded tile), or 0. */
  classAt(x: number, z: number): number {
    const t = this.tileAt(x, z);
    if (!t || !t.classData) return 0;
    const ix = Math.min(SAMPLES - 1, Math.max(0, Math.round(((x - t.x0) / t.size) * (SAMPLES - 1))));
    const iz = Math.min(SAMPLES - 1, Math.max(0, Math.round(((z - t.z0) / t.size) * (SAMPLES - 1))));
    return t.classData[iz * SAMPLES + ix];
  }

  /** Unit surface normal at a world position (finite differences over the finest loaded tile). */
  normalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 2;
    const hx = (this.heightAt(x + e, z) ?? 0) - (this.heightAt(x - e, z) ?? 0);
    const hz = (this.heightAt(x, z + e) ?? 0) - (this.heightAt(x, z - e) ?? 0);
    return out.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  }

  /** Drop the least recently used tiles once over budget. Call once per frame. */
  trim(): void {
    this.frame++;
    if (this.tiles.size <= this.maxTiles) return;
    const list = [...this.tiles.entries()].filter(([, t]) => t.state !== 'loading' && t.level > 0 && this.frame - t.lastUsed > 30);
    list.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    const drop = Math.min(list.length, this.tiles.size - this.maxTiles);
    for (let i = 0; i < drop; i++) {
      const [k, t] = list[i];
      t.heightTex?.dispose();
      t.slopeTex?.dispose();
      t.classTex?.dispose();
      if (this.lastHit === t) this.lastHit = null;
      this.tiles.delete(k);
    }
  }
}
