import * as THREE from 'three';
import type { TileWorkers } from '../util/TileWorkers';
import { packMaterial } from './pack';
import { fetchRetry } from '../util/net';

export interface MaterialInfo {
  name: string;
  group: string;
  /** edge length of one repeat in metres (a power of two) */
  size: number;
  /** mean linear albedo */
  mean: [number, number, number];
  rough: number;
  source: string;
  /** layer in the library's array textures */
  layer: number;
}

interface Manifest {
  sizes: number[];
  materials: Omit<MaterialInfo, 'layer'>[];
}

function srgbByte(linear: number): number {
  const c = linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
}

/** Image decoding on the main thread, for browsers whose workers cannot do it. */
export async function decodeOnMain(url: string): Promise<ImageData> {
  const res = await fetchRetry(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = document.createElement('canvas');
  cv.width = bmp.width;
  cv.height = bmp.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

/**
 * The shared set of scanned PBR materials (see pipeline/materials.py), held on the GPU as two
 * array textures so any shader can pick a material by layer number:
 *   albedo  RGBA8  sRGB colour, height map in alpha
 *   normal  RG8    tangent-space normal x, y (OpenGL convention), at half the size
 * Layers start as the material's flat mean colour and sharpen as their images stream in, so
 * nothing waits on the downloads.
 */
export class MaterialLibrary {
  readonly albedo: THREE.DataArrayTexture;
  readonly normal: THREE.DataArrayTexture;
  readonly info: MaterialInfo[] = [];
  readonly byName = new Map<string, MaterialInfo>();
  /** resolves when every layer has streamed in */
  complete: Promise<void> = Promise.resolve();
  /** layers still on their way */
  pending = 0;

  private mipTimer = 0;

  private constructor(
    private renderer: THREE.WebGLRenderer,
    readonly size: number,
    count: number,
    anisotropy: number,
  ) {
    const mk = (s: number, format: THREE.PixelFormat, colorSpace: THREE.ColorSpace): THREE.DataArrayTexture => {
      const t = new THREE.DataArrayTexture(null, s, s, count);
      t.format = format;
      t.type = THREE.UnsignedByteType;
      t.colorSpace = colorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = anisotropy;
      t.unpackAlignment = 1;
      // storage only: the layers are written one by one, straight to the GPU
      t.source.dataReady = false;
      t.needsUpdate = true;
      renderer.initTexture(t);
      return t;
    };
    this.albedo = mk(size, THREE.RGBAFormat, THREE.SRGBColorSpace);
    this.normal = mk(size / 2, THREE.RGFormat, THREE.NoColorSpace);
  }

  /**
   * @param names materials to load, in layer order (unknown names are skipped with a warning)
   * @param size wanted texture size; the nearest packed size not above it is used
   */
  static async load(
    renderer: THREE.WebGLRenderer,
    workers: TileWorkers,
    baseUrl: string,
    names: string[],
    size: number,
    anisotropy: number,
  ): Promise<MaterialLibrary> {
    const abs = new URL(baseUrl, document.baseURI).href;
    const res = await fetchRetry(`${abs}materials.json`);
    if (!res.ok) throw new Error(`materials manifest: HTTP ${res.status}`);
    const manifest = (await res.json()) as Manifest;
    const sizes = [...manifest.sizes].sort((a, b) => b - a);
    const use = sizes.find((s) => s <= size) ?? sizes[sizes.length - 1];
    const wanted = names.filter((n) => {
      const ok = manifest.materials.some((m) => m.name === n);
      if (!ok) console.warn(`material "${n}" is not in the library`);
      return ok;
    });
    const lib = new MaterialLibrary(renderer, use, Math.max(1, wanted.length), anisotropy);
    wanted.forEach((n, layer) => {
      const m = { ...manifest.materials.find((x) => x.name === n)!, layer };
      lib.info.push(m);
      lib.byName.set(n, m);
    });

    // flat stand-ins first
    const px = use * use;
    const flatA = new Uint8Array(px * 4);
    const flatN = new Uint8Array((px / 4) * 2).fill(128);
    for (const m of lib.info) {
      const r = srgbByte(m.mean[0]);
      const g = srgbByte(m.mean[1]);
      const b = srgbByte(m.mean[2]);
      for (let i = 0; i < px * 4; i += 4) {
        flatA[i] = r;
        flatA[i + 1] = g;
        flatA[i + 2] = b;
        flatA[i + 3] = 128;
      }
      lib.write(lib.albedo, m.layer, use, flatA);
      lib.write(lib.normal, m.layer, use / 2, flatN);
    }
    lib.mips();

    lib.pending = lib.info.length;
    lib.complete = Promise.all(
      lib.info.map(async (m) => {
        const a = `${abs}${m.name}_${use}_a.webp`;
        const n = `${abs}${m.name}_${use}_n.jpg`;
        try {
          const r = await workers.request(a, 'material', () => 40 + m.layer * 25, undefined, undefined, n);
          let albedo = r.data as Uint8Array | undefined;
          let normal = r.data2;
          if (!r.ok || !albedo || !normal) {
            // browsers without image decoding in workers: do it here
            const packed = packMaterial(await decodeOnMain(a), await decodeOnMain(n));
            albedo = packed.albedo;
            normal = packed.normal;
          }
          if (albedo.length !== px * 4 || normal.length !== (px / 4) * 2) throw new Error('unexpected image size');
          lib.write(lib.albedo, m.layer, use, albedo);
          lib.write(lib.normal, m.layer, use / 2, normal);
          lib.mipsSoon();
        } catch (err) {
          console.warn(`material "${m.name}" failed to load`, err);
        } finally {
          lib.pending--;
        }
      }),
    ).then(() => undefined);
    return lib;
  }

  /** Layer of a material, or 0 (with a warning) when the library does not have it. */
  layer(name: string): number {
    const m = this.byName.get(name);
    if (!m) {
      console.warn(`material "${name}" is not loaded`);
      return 0;
    }
    return m.layer;
  }

  private bind(tex: THREE.DataArrayTexture): WebGL2RenderingContext {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const handle = (this.renderer.properties.get(tex) as { __webglTexture: WebGLTexture }).__webglTexture;
    this.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
    return gl;
  }

  private write(tex: THREE.DataArrayTexture, layer: number, size: number, data: Uint8Array): void {
    const gl = this.bind(tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, size, size, 1, tex === this.albedo ? gl.RGBA : gl.RG, gl.UNSIGNED_BYTE, data);
  }

  private mips(): void {
    for (const t of [this.albedo, this.normal]) {
      const gl = this.bind(t);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
  }

  /** Rebuilding the mip chain touches every layer, so do it once per burst of arrivals. */
  private mipsSoon(): void {
    if (this.mipTimer) return;
    this.mipTimer = window.setTimeout(() => {
      this.mipTimer = 0;
      this.mips();
    }, 120);
  }

  dispose(): void {
    if (this.mipTimer) clearTimeout(this.mipTimer);
    this.albedo.dispose();
    this.normal.dispose();
  }
}
