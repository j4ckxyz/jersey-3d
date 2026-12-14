import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One octave of tileable value noise on a size x size image with the given lattice period. */
function octave(size: number, period: number, rnd: () => number): Float32Array {
  const lat = new Float32Array(period * period);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const out = new Float32Array(size * size);
  const s = period / size;
  for (let y = 0; y < size; y++) {
    const fy = y * s;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const wy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const ya = (y0 % period) * period;
    const yb = ((y0 + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const fx = x * s;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const wx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
      const xa = x0 % period;
      const xb = (x0 + 1) % period;
      const a = lat[ya + xa] + (lat[ya + xb] - lat[ya + xa]) * wx;
      const b = lat[yb + xa] + (lat[yb + xb] - lat[yb + xa]) * wx;
      out[y * size + x] = a + (b - a) * wy;
    }
  }
  return out;
}

let shared: THREE.DataTexture | null = null;

/**
 * A 256 x 256 tileable noise texture shared by every material:
 *   R: fractal noise (5 octaves from 4 cells), G: an independent fractal noise,
 *   B: fine fractal noise (from 32 cells), A: white noise.
 * Sampling a texture is several times cheaper than computing noise in the shader, which matters
 * on integrated graphics.
 */
export function noiseTexture(): THREE.DataTexture {
  if (shared) return shared;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const fbm = (seed: number, basePeriod: number, octaves: number): Float32Array => {
    const rnd = mulberry32(seed);
    const acc = new Float32Array(size * size);
    let amp = 0.5;
    let norm = 0;
    let period = basePeriod;
    for (let o = 0; o < octaves && period <= size / 2; o++) {
      const oc = octave(size, period, rnd);
      for (let i = 0; i < acc.length; i++) acc[i] += oc[i] * amp;
      norm += amp;
      amp *= 0.5;
      period *= 2;
    }
    // stretch to use the whole range
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < acc.length; i++) {
      acc[i] /= norm;
      if (acc[i] < mn) mn = acc[i];
      if (acc[i] > mx) mx = acc[i];
    }
    for (let i = 0; i < acc.length; i++) acc[i] = (acc[i] - mn) / (mx - mn);
    return acc;
  };
  const r = fbm(1234, 4, 5);
  const g = fbm(9876, 4, 5);
  const b = fbm(4242, 32, 3);
  const white = mulberry32(777);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round(r[i] * 255);
    data[i * 4 + 1] = Math.round(g[i] * 255);
    data[i * 4 + 2] = Math.round(b[i] * 255);
    data[i * 4 + 3] = Math.floor(white() * 256);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  shared = t;
  return t;
}
