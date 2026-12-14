import * as THREE from 'three';
import { decodeOnMain } from '../materials/MaterialLibrary';
import { packFoliage } from '../materials/pack';
import type { TileWorkers } from '../util/TileWorkers';
import { fetchRetry } from '../util/net';

export interface FoliageKind {
  name: string;
  /** edge length of one card of the sheet (m) */
  card: number;
  /** mean linear colour of the leaves */
  mean: [number, number, number];
  cover: number;
  bare: boolean;
  /** layer in the library's array texture */
  layer: number;
}

interface Manifest {
  sizes: number[];
  cards: [number, number];
  kinds: Omit<FoliageKind, 'layer'>[];
}

/**
 * The foliage sheets (pipeline/build_foliage.py) as one RGBA8 array texture: sRGB colour, and
 * coverage in alpha with a mip chain that keeps crowns from thinning out with distance (see
 * packFoliage). Layers are empty until their images arrive.
 */
export class FoliageLibrary {
  readonly texture: THREE.DataArrayTexture;
  readonly kinds = new Map<string, FoliageKind>();
  /** resolves when every sheet is in */
  complete: Promise<void> = Promise.resolve();
  pending = 0;

  private constructor(
    private renderer: THREE.WebGLRenderer,
    readonly size: number,
    count: number,
    anisotropy: number,
  ) {
    const t = new THREE.DataArrayTexture(null, size, size, count);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; // reserves the whole chain; the levels themselves are written below
    t.anisotropy = anisotropy;
    t.unpackAlignment = 1;
    t.source.dataReady = false;
    t.needsUpdate = true;
    renderer.initTexture(t);
    this.texture = t;
  }

  static async load(renderer: THREE.WebGLRenderer, workers: TileWorkers, baseUrl: string, size: number, anisotropy: number): Promise<FoliageLibrary> {
    const abs = new URL(baseUrl, document.baseURI).href;
    const res = await fetchRetry(`${abs}foliage.json`);
    if (!res.ok) throw new Error(`foliage manifest: HTTP ${res.status}`);
    const manifest = (await res.json()) as Manifest;
    const sizes = [...manifest.sizes].sort((a, b) => b - a);
    const use = sizes.find((s) => s <= size) ?? sizes[sizes.length - 1];
    const lib = new FoliageLibrary(renderer, use, manifest.kinds.length, anisotropy);
    manifest.kinds.forEach((k, layer) => lib.kinds.set(k.name, { ...k, layer }));
    lib.pending = manifest.kinds.length;
    lib.complete = Promise.all(
      [...lib.kinds.values()].map(async (k) => {
        const c = `${abs}${k.name}_${use}_c.webp`;
        const a = `${abs}${k.name}_${use}_a.webp`;
        try {
          const r = await workers.request(c, 'foliage', () => 20 + k.layer, undefined, undefined, a);
          let data = r.data as Uint8Array | undefined;
          if (!r.ok || !data) data = packFoliage(await decodeOnMain(c), await decodeOnMain(a)).data;
          lib.write(k.layer, data);
        } catch (err) {
          console.warn(`foliage "${k.name}" failed to load`, err);
        } finally {
          lib.pending--;
        }
      }),
    ).then(() => undefined);
    return lib;
  }

  layer(name: string): number {
    const k = this.kinds.get(name);
    if (!k) {
      console.warn(`foliage "${name}" is not in the library`);
      return 0;
    }
    return k.layer;
  }

  private write(layer: number, chain: Uint8Array): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const handle = (this.renderer.properties.get(this.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
    this.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    let off = 0;
    let level = 0;
    for (let s = this.size; s >= 1; s >>= 1) {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level++, 0, 0, layer, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, chain.subarray(off, off + s * s * 4));
      off += s * s * 4;
    }
  }

  dispose(): void {
    this.texture.dispose();
  }
}
