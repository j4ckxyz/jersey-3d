import * as THREE from 'three';
import type { App } from '../core/App';
import type { Quality } from '../core/quality';
import { WORLD_ORIGIN } from '../geo/projection';
import type { MaterialLibrary } from '../materials/MaterialLibrary';
import type { ShadowField } from '../shadow/ShadowField';
import { tideHeight } from '../sea/tide';
import type { TerrainData } from './TerrainData';
import { MAX_CLASSES } from './terrain.glsl';
import { fetchRetry } from '../util/net';

/**
 * How each land-cover class looks. `mat` names a material of the library; `own` is the share of
 * the material's own colour that is kept near the viewer (the rest follows the satellite map:
 * natural ground takes its colour entirely from the imagery, man-made surfaces keep theirs);
 * `colour` moves the material's mean colour to a target (linear RGB); `wet` is how strongly the
 * surface responds to being below the tide line (1 = sand that mirrors the sky).
 */
interface ClassLook {
  mat: string;
  own?: number;
  colour?: [number, number, number];
  wet?: number;
  water?: boolean;
}

export const CLASS_LOOK: Record<string, ClassLook> = {
  none: { mat: 'grass_pasture' },
  pasture: { mat: 'grass_pasture' },
  lawn: { mat: 'grass_pasture' },
  meadow: { mat: 'grass_meadow' },
  crop: { mat: 'grass_meadow' },
  soil: { mat: 'soil' },
  wood: { mat: 'forest_floor' },
  scrub: { mat: 'grass_leafy' },
  heath: { mat: 'heath' },
  dune: { mat: 'grass_dry' },
  marsh: { mat: 'grass_meadow', wet: 0.3 },
  sand_dry: { mat: 'sand_dry' },
  sand_wet: { mat: 'sand_wet', wet: 1 },
  shingle: { mat: 'shingle', wet: 0.45 },
  rock: { mat: 'rock_granite', wet: 0.55 },
  cliff: { mat: 'rock_cliff' },
  mud: { mat: 'mud', wet: 1 },
  paved: { mat: 'asphalt', own: 1, colour: [0.105, 0.103, 0.1] },
  concrete: { mat: 'concrete', own: 1, colour: [0.24, 0.235, 0.22], wet: 0.4 },
  urban: { mat: 'concrete', own: 1, colour: [0.175, 0.17, 0.16] },
  garden: { mat: 'grass_pasture', own: 0.75, colour: [0.062, 0.088, 0.034] },
  water: { mat: 'mud', own: 1, wet: 1, water: true },
  quarry: { mat: 'rock_granite', own: 0.3 },
  track: { mat: 'dirt', own: 0.6, colour: [0.19, 0.16, 0.12] },
  seabed_sand: { mat: 'sand_flat', wet: 1 },
  seabed_rock: { mat: 'rock_coast', wet: 0.55 },
  building: { mat: 'gravel', own: 1 },
  farmyard: { mat: 'gravel', own: 0.8 },
};

/** texture coordinates are taken relative to the camera modulo this (every repeat divides it) */
const UV_PERIOD = 640;

/**
 * What the ground is made of: the material library, the per-class look-up tables and the
 * satellite colour map, packaged as the uniforms of the terrain shader.
 */
export class Surface {
  readonly uniforms: Record<string, THREE.IUniform>;
  /** 1 x 1 class texture for tiles without class data: open sea bed */
  readonly seaClass: THREE.DataTexture;
  private tintRect = new THREE.Vector4();
  private tintOrigin = new THREE.Vector2();
  private uvOff = new THREE.Vector2();
  private fade = new THREE.Vector4();
  private wet = new THREE.Vector4();
  private wetAt = -Infinity;

  private constructor(
    readonly data: TerrainData,
    readonly library: MaterialLibrary,
    tint: THREE.Texture,
    quality: Quality,
    shadows: ShadowField,
  ) {
    const meta = data.surface!;
    const A: THREE.Vector4[] = [];
    const B: THREE.Vector4[] = [];
    const C: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_CLASSES; i++) {
      const name = meta.classes[i] ?? 'none';
      const look = CLASS_LOOK[name] ?? CLASS_LOOK.none;
      const m = library.byName.get(look.mat) ?? library.info[0];
      const own = look.own ?? 0;
      const k = look.colour ? look.colour.map((c, j) => c / Math.max(m.mean[j], 1e-3)) : [1, 1, 1];
      A.push(new THREE.Vector4(m.layer, 1 / m.size, 1 - own, look.wet ?? 0));
      B.push(new THREE.Vector4(1 / Math.max(m.mean[0], 1e-3), 1 / Math.max(m.mean[1], 1e-3), 1 / Math.max(m.mean[2], 1e-3), m.rough));
      C.push(new THREE.Vector4(k[0], k[1], k[2], look.water ? 1 : 0));
    }
    const sea = Math.max(0, meta.classes.indexOf('seabed_sand'));
    this.seaClass = new THREE.DataTexture(new Uint8Array([sea]), 1, 1, THREE.RedIntegerFormat, THREE.UnsignedByteType);
    this.seaClass.internalFormat = 'R8UI';
    this.seaClass.minFilter = THREE.NearestFilter;
    this.seaClass.magFilter = THREE.NearestFilter;
    this.seaClass.unpackAlignment = 1;
    this.seaClass.needsUpdate = true;

    const a = meta.albedo;
    const w = a.width * a.metresPerPixel;
    const h = a.height * a.metresPerPixel;
    this.tintOrigin.set(a.e0 - WORLD_ORIGIN.e, WORLD_ORIGIN.n - a.n1);
    this.tintRect.set(0, 0, 1 / w, 1 / h);
    this.uniforms = {
      uTintMap: { value: tint },
      uTintRect: { value: this.tintRect },
      uMatA: { value: library.albedo },
      uMatN: { value: library.normal },
      uClassA: { value: A },
      uClassB: { value: B },
      uClassC: { value: C },
      uUvOff: { value: this.uvOff },
      uFade: { value: this.fade },
      uWet: { value: this.wet },
      ...shadows.uniforms,
    };
    this.setQuality(quality);
  }

  /** the materials the terrain needs from the shared library */
  static materialNames(): string[] {
    return [...new Set(Object.values(CLASS_LOOK).map((l) => l.mat))];
  }

  static async create(app: App, data: TerrainData, library: MaterialLibrary, shadows: ShadowField): Promise<Surface | null> {
    const meta = data.surface;
    if (!meta) return null;
    const q = app.quality;
    const tint = await loadTint(`${data.baseUrl}surface/${meta.albedo.file}`, q.name === 'low' ? 0.5 : 1, q.anisotropy);
    return new Surface(data, library, tint, q, shadows);
  }

  setQuality(q: Quality): void {
    const far = q.name === 'low' ? 160 : 320 * Math.max(1, q.terrainDetail);
    this.fade.set(9, 1 / 30, far, 1 / far);
  }

  update(app: App): void {
    const cam = app.camera.position;
    this.uvOff.set(((cam.x % UV_PERIOD) + UV_PERIOD) % UV_PERIOD, ((cam.z % UV_PERIOD) + UV_PERIOD) % UV_PERIOD);
    this.tintRect.x = this.tintOrigin.x - cam.x;
    this.tintRect.y = this.tintOrigin.y - cam.z;
    // the highest the sea has been over the last half tide: ground below that is still wet
    const now = app.clock.ms;
    if (Math.abs(now - this.wetAt) > 60000) {
      this.wetAt = now;
      let hi = -Infinity;
      for (let m = 0; m <= 390; m += 15) hi = Math.max(hi, tideHeight(now - m * 60000));
      this.wet.x = hi;
    }
  }
}

async function loadTint(url: string, scale: number, anisotropy: number): Promise<THREE.Texture> {
  const res = await fetchRetry(url);
  if (!res.ok) throw new Error(`ground colour map: HTTP ${res.status}`);
  const blob = await res.blob();
  let bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (scale < 1) {
    const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * scale), resizeHeight: Math.round(bmp.height * scale), resizeQuality: 'high' });
    bmp.close();
    bmp = small;
  }
  const t = new THREE.Texture(bmp);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.max(4, anisotropy);
  t.needsUpdate = true;
  return t;
}
