/// <reference lib="webworker" />
/**
 * Tile worker: fetches a JRT raster tile, inflates and un-predicts it, and derives what the
 * renderer needs (normal map, min/max blocks) off the main thread. It also decodes and packs the
 * images of the material library.
 */

import { packFoliage, packMaterial } from '../materials/pack';
import { fetchRetry } from '../util/net';

export interface TileRequest {
  id: number;
  url: string;
  /**
   * height: tile for the terrain mesh; half: heights as half-float metres (filterable); raw:
   * samples as stored; material: an albedo image (url) and a normal + height image (url2);
   * foliage: a colour image (url) and a coverage image (url2), returned as an RGBA8 mip chain;
   * bytes: the file as it is (inflated); building: the same, with the roof edges that throw shadows
   */
  kind: 'height' | 'half' | 'raw' | 'material' | 'foliage' | 'bytes' | 'building';
  url2?: string;
  /** metres per sample, for the slope map */
  spacing?: number;
  /** extra samples around the tile that are only there for the slope map */
  apron?: number;
}

export interface TileResponse {
  id: number;
  ok: boolean;
  error?: string;
  width?: number;
  height?: number;
  channels?: number;
  scale?: number;
  offset?: number;
  /** u16 samples (height), u8 samples (raw), or RGBA8 albedo + height (material) */
  data?: Uint16Array | Uint8Array;
  /** material: RG8 normal x, y at half the size */
  data2?: Uint8Array;
  /** slope map: (dh/dx, dh/dz) as half-float bits, same size as the tile */
  slopes?: Uint16Array;
  /** 8 x 8 blocks of [min, max] in metres */
  minmax?: Float32Array;
  /** building: 8 u16 per edge (x, z, height, 1 if inferred; x, z, height, 0) in the codes of the tile */
  edges?: Uint16Array;
}

/**
 * The edges of the roofs in a building tile (town/Buildings.ts) that can be the outline of a
 * shadow: every edge of a face that is not upright, except where two faces in one plane meet.
 * The shadow field hangs a "skirt" from each of them (shadow/ShadowField.ts).
 */
function roofEdges(bytes: Uint8Array): Uint16Array {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || dv.getUint32(0, true) !== 0x3144424a) return new Uint16Array(0); // 'JBD1'
  const nv = dv.getUint32(4, true);
  const ni = dv.getUint32(8, true);
  const vAt = bytes.byteOffset + 20;
  const iAt = vAt + nv * 20;
  if (bytes.length < 20 + nv * 20 + ni * 4) return new Uint16Array(0);
  const codes = new Uint16Array(bytes.buffer.slice(vAt, vAt + nv * 20));
  const idx = new Uint32Array(bytes.buffer.slice(iAt, iAt + ni * 4));
  // corners that coincide are one corner
  const ids = new Uint32Array(nv);
  const byPos = new Map<number, number>();
  for (let v = 0; v < nv; v++) {
    const key = codes[v * 10] + codes[v * 10 + 1] * 65536 + codes[v * 10 + 2] * 4294967296;
    let id = byPos.get(key);
    if (id === undefined) {
      id = byPos.size;
      byPos.set(key, id);
    }
    ids[v] = id;
  }
  const KXZ = 1024 / 65535; // metres per code, near enough: only directions are compared
  const KY = 0.005;
  const slot = new Map<number, number>();
  let ea = new Uint32Array(4096);
  let eb = new Uint32Array(4096);
  let en = new Float32Array(4096 * 3);
  let keep = new Uint8Array(4096);
  let ne = 0;
  for (let t = 0; t + 2 < ni; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    const ax = codes[a * 10] * KXZ;
    const ay = codes[a * 10 + 2] * KY;
    const az = codes[a * 10 + 1] * KXZ;
    const ux = codes[b * 10] * KXZ - ax;
    const uy = codes[b * 10 + 2] * KY - ay;
    const uz = codes[b * 10 + 1] * KXZ - az;
    const vx = codes[c * 10] * KXZ - ax;
    const vy = codes[c * 10 + 2] * KY - ay;
    const vz = codes[c * 10 + 1] * KXZ - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-7) continue;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    nx /= len;
    ny /= len;
    nz /= len;
    if (ny < 0.2) continue; // a wall
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      const q = k === 0 ? b : k === 1 ? c : a;
      const ip = ids[p];
      const iq = ids[q];
      if (ip === iq) continue;
      const key = ip < iq ? ip * 67108864 + iq : iq * 67108864 + ip;
      const at = slot.get(key);
      if (at === undefined) {
        if (ne === keep.length) {
          const grow = <T extends Uint32Array | Float32Array | Uint8Array>(o: T, per: number): T => {
            const n = new (o.constructor as new (n: number) => T)(ne * 2 * per);
            n.set(o);
            return n;
          };
          ea = grow(ea, 1);
          eb = grow(eb, 1);
          en = grow(en, 3);
          keep = grow(keep, 1);
        }
        slot.set(key, ne);
        ea[ne] = p;
        eb[ne] = q;
        en[ne * 3] = nx;
        en[ne * 3 + 1] = ny;
        en[ne * 3 + 2] = nz;
        keep[ne] = 1;
        ne++;
      } else if (keep[at] === 1 && en[at * 3] * nx + en[at * 3 + 1] * ny + en[at * 3 + 2] * nz > 0.9995) {
        keep[at] = 0; // the two faces lie in one plane: no edge there
      } else {
        keep[at] = 2;
      }
    }
  }
  let n = 0;
  for (let i = 0; i < ne; i++) if (keep[i]) n++;
  const out = new Uint16Array(n * 8);
  let o = 0;
  for (let i = 0; i < ne; i++) {
    if (!keep[i]) continue;
    const p = ea[i] * 10;
    const q = eb[i] * 10;
    out[o] = codes[p];
    out[o + 1] = codes[p + 1];
    out[o + 2] = codes[p + 2];
    out[o + 3] = (codes[p + 6] >> 9) & 1;
    out[o + 4] = codes[q];
    out[o + 5] = codes[q + 1];
    out[o + 6] = codes[q + 2];
    out[o + 7] = 0;
    o += 8;
  }
  return out;
}

async function fetchInflate(url: string): Promise<ArrayBuffer> {
  const res = await fetchRetry(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${url}`);
  const head = new Uint8Array(await res.clone().arrayBuffer());
  // tiles are gzip members; a server that already applied Content-Encoding hands us inflated bytes
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const ds = new DecompressionStream('gzip');
    return await new Response(new Blob([head]).stream().pipeThrough(ds)).arrayBuffer();
  }
  return head.buffer;
}

function decodeJrt(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'JRT1') throw new Error('not a JRT tile');
  const width = dv.getUint16(4, true);
  const height = dv.getUint16(6, true);
  const dtype = dv.getUint8(8);
  const channels = dv.getUint8(9);
  const predictor = dv.getUint8(10);
  const scale = dv.getFloat32(12, true);
  const offset = dv.getFloat32(16, true);
  const body = new Uint8Array(buf, 20);
  const n = width * height;
  if (dtype === 1) {
    // stored as channel planes; interleave
    if (channels === 1) return { width, height, channels, scale, offset, data: body.slice(0, n) };
    const out = new Uint8Array(n * channels);
    for (let c = 0; c < channels; c++) {
      const plane = body.subarray(c * n, (c + 1) * n);
      for (let i = 0; i < n; i++) out[i * channels + c] = plane[i];
    }
    return { width, height, channels, scale, offset, data: out };
  }
  const out = new Uint16Array(n * channels);
  for (let c = 0; c < channels; c++) {
    const lo = body.subarray(c * 2 * n, c * 2 * n + n);
    const hi = body.subarray(c * 2 * n + n, c * 2 * n + 2 * n);
    const a = channels === 1 ? out : new Uint16Array(n);
    if (predictor === 1) {
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const i = row + x;
          const z = lo[i] | (hi[i] << 8);
          const r = (z >>> 1) ^ -(z & 1);
          let pred = 0;
          if (y === 0) pred = x === 0 ? 0 : a[i - 1];
          else if (x === 0) pred = a[i - width];
          else pred = a[i - 1] + a[i - width] - a[i - width - 1];
          a[i] = (pred + r) & 0xffff;
        }
      }
    } else {
      for (let i = 0; i < n; i++) a[i] = lo[i] | (hi[i] << 8);
    }
    if (channels !== 1) for (let i = 0; i < n; i++) out[i * channels + c] = a[i];
  }
  return { width, height, channels, scale, offset, data: out };
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** float -> IEEE half-float bits (round to nearest) */
function toHalf(v: number): number {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = ((x >>> 23) & 0xff) - 112;
  const mant = x & 0x7fffff;
  if (exp <= 0) {
    if (exp < -10) return sign;
    return sign | (((mant | 0x800000) >> (1 - exp)) + 0x1000) >> 13;
  }
  if (exp >= 31) return sign | 0x7c00;
  return sign | ((exp << 10) + ((mant + 0x1000) >> 13));
}

/**
 * Strips the apron and derives the slope map (dh/dx, dh/dz as half floats: 8 bits would band
 * visibly on smooth ground under a low sun) and coarse min/max blocks.
 */
function deriveHeight(t: ReturnType<typeof decodeJrt>, spacing: number, apron: number) {
  const W = t.width;
  const H = t.height;
  const w = W - 2 * apron;
  const h = H - 2 * apron;
  const src = t.data as Uint16Array;
  const data = new Uint16Array(w * h);
  const slopes = new Uint16Array(w * h * 2);
  const k = t.scale / (2 * spacing);
  for (let y = 0; y < h; y++) {
    const sy = y + apron;
    const ya = sy > 0 ? sy - 1 : sy;
    const yb = sy < H - 1 ? sy + 1 : sy;
    const ky = yb - ya === 2 ? k : 2 * k;
    for (let x = 0; x < w; x++) {
      const sx = x + apron;
      const xa = sx > 0 ? sx - 1 : sx;
      const xb = sx < W - 1 ? sx + 1 : sx;
      const kx = xb - xa === 2 ? k : 2 * k;
      const o = y * w + x;
      data[o] = src[sy * W + sx];
      slopes[o * 2] = toHalf((src[sy * W + xb] - src[sy * W + xa]) * kx);
      slopes[o * 2 + 1] = toHalf((src[yb * W + sx] - src[ya * W + sx]) * ky); // rows run north -> south = +z
    }
  }
  const B = 8;
  const minmax = new Float32Array(B * B * 2);
  const bs = (w - 1) / B;
  for (let by = 0; by < B; by++) {
    for (let bx = 0; bx < B; bx++) {
      let mn = 65535;
      let mx = 0;
      const xa = Math.floor(bx * bs);
      const xb = Math.min(w - 1, Math.ceil((bx + 1) * bs));
      const ya = Math.floor(by * bs);
      const yb = Math.min(h - 1, Math.ceil((by + 1) * bs));
      for (let y = ya; y <= yb; y++) {
        for (let x = xa; x <= xb; x++) {
          const v = data[y * w + x];
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
      }
      minmax[(by * B + bx) * 2] = mn * t.scale + t.offset;
      minmax[(by * B + bx) * 2 + 1] = mx * t.scale + t.offset;
    }
  }
  return { data, slopes, minmax, width: w, height: h };
}

async function decodeImage(url: string): Promise<ImageData> {
  const res = await fetchRetry(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context in worker');
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

async function decodeMaterial(req: TileRequest): Promise<{ res: TileResponse; transfer: Transferable[] }> {
  const [a, n] = await Promise.all([decodeImage(req.url), decodeImage(req.url2!)]);
  const m = packMaterial(a, n);
  return {
    res: { id: req.id, ok: true, width: m.width, height: m.height, channels: 4, data: m.albedo, data2: m.normal },
    transfer: [m.albedo.buffer, m.normal.buffer],
  };
}

self.onmessage = async (ev: MessageEvent<TileRequest>) => {
  const req = ev.data;
  try {
    if (req.kind === 'material') {
      const m = await decodeMaterial(req);
      (self as unknown as Worker).postMessage(m.res, m.transfer);
      return;
    }
    if (req.kind === 'foliage') {
      const [c, a] = await Promise.all([decodeImage(req.url), decodeImage(req.url2!)]);
      const f = packFoliage(c, a);
      const res: TileResponse = { id: req.id, ok: true, width: f.size, height: f.size, channels: 4, data: f.data };
      (self as unknown as Worker).postMessage(res, [f.data.buffer]);
      return;
    }
    if (req.kind === 'bytes' || req.kind === 'building') {
      const bytes = new Uint8Array(await fetchInflate(req.url));
      const res: TileResponse = { id: req.id, ok: true, data: bytes };
      const transfer: Transferable[] = [bytes.buffer];
      if (req.kind === 'building') {
        res.edges = roofEdges(bytes);
        transfer.push(res.edges.buffer);
      }
      (self as unknown as Worker).postMessage(res, transfer);
      return;
    }
    const buf = await fetchInflate(req.url);
    const t = decodeJrt(buf);
    const res: TileResponse = { id: req.id, ok: true, width: t.width, height: t.height, channels: t.channels, scale: t.scale, offset: t.offset, data: t.data };
    const transfer: Transferable[] = [];
    if (req.kind === 'height') {
      const d = deriveHeight(t, req.spacing ?? 2, req.apron ?? 0);
      res.data = d.data;
      res.width = d.width;
      res.height = d.height;
      res.slopes = d.slopes;
      res.minmax = d.minmax;
      transfer.push(d.data.buffer, d.slopes.buffer, d.minmax.buffer);
    } else if (req.kind === 'half') {
      const src = t.data;
      const out = new Uint16Array(src.length);
      for (let i = 0; i < src.length; i++) out[i] = toHalf(src[i] * t.scale + t.offset);
      res.data = out;
      transfer.push(out.buffer);
    } else {
      transfer.push(t.data.buffer);
    }
    (self as unknown as Worker).postMessage(res, transfer);
  } catch (err) {
    const res: TileResponse = { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
    (self as unknown as Worker).postMessage(res);
  }
};
