export interface PackedMaterial {
  width: number;
  height: number;
  /** RGBA8: albedo (sRGB) with the height map in alpha */
  albedo: Uint8Array;
  /** RG8: tangent-space normal x, y at the size of the source normal image */
  normal: Uint8Array;
  normalWidth: number;
  normalHeight: number;
}

/**
 * A material layer arrives as two images: albedo at full size, and normal xy + height at half
 * size (see pipeline/build_materials.py). This packs them into the two textures the shaders
 * read; the height is enlarged bilinearly (wrapping, since the images tile). Runs in the tile
 * workers, or on the main thread where workers cannot decode images.
 */
export function packMaterial(a: ImageData, n: ImageData): PackedMaterial {
  const w = a.width;
  const h = a.height;
  const out = new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength);
  const nw = n.width;
  const nh = n.height;
  const nd = n.data;
  const rg = new Uint8Array(nw * nh * 2);
  for (let i = 0, j = 0; i < nw * nh; i++, j += 4) {
    rg[i * 2] = nd[j];
    rg[i * 2 + 1] = nd[j + 1];
  }
  const sx = nw / w;
  const sy = nh / h;
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) * sy - 0.5;
    const y0 = Math.floor(fy);
    const ay = fy - y0;
    const ya = ((y0 % nh) + nh) % nh;
    const yb = (ya + 1) % nh;
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) * sx - 0.5;
      const x0 = Math.floor(fx);
      const ax = fx - x0;
      const xa = ((x0 % nw) + nw) % nw;
      const xb = (xa + 1) % nw;
      const v =
        (nd[(ya * nw + xa) * 4 + 2] * (1 - ax) + nd[(ya * nw + xb) * 4 + 2] * ax) * (1 - ay) +
        (nd[(yb * nw + xa) * 4 + 2] * (1 - ax) + nd[(yb * nw + xb) * 4 + 2] * ax) * ay;
      out[(y * w + x) * 4 + 3] = v + 0.5;
    }
  }
  return { width: w, height: h, albedo: out, normal: rg, normalWidth: nw, normalHeight: nh };
}

export interface PackedFoliage {
  size: number;
  /** RGBA8 mip chain, largest level first, levels packed end to end */
  data: Uint8Array;
}

/**
 * A foliage sheet arrives as a colour image and a coverage image. This packs them into RGBA8
 * with a full mip chain in which every level keeps the coverage of the full-size image: plain
 * averaging thins leaves and twigs out with distance until crowns go see-through, so each
 * level's alpha is scaled until as much of it passes the cut-off (0.5) as at full size.
 */
export function packFoliage(c: ImageData, a: ImageData): PackedFoliage {
  const size = c.width;
  if (c.height !== size || a.width !== size || a.height !== size || (size & (size - 1)) !== 0) throw new Error('foliage sheets must be square powers of two');
  let total = 0;
  for (let s = size; s >= 1; s >>= 1) total += s * s;
  const out = new Uint8Array(total * 4);
  const cd = c.data;
  const ad = a.data;
  const n0 = size * size;
  let covered = 0;
  for (let i = 0; i < n0; i++) {
    out[i * 4] = cd[i * 4];
    out[i * 4 + 1] = cd[i * 4 + 1];
    out[i * 4 + 2] = cd[i * 4 + 2];
    const al = ad[i * 4];
    out[i * 4 + 3] = al;
    if (al >= 128) covered++;
  }
  const target = covered / n0;
  // unscaled alpha of the previous level, so the scaling does not compound
  let prevAlpha = new Float32Array(n0);
  for (let i = 0; i < n0; i++) prevAlpha[i] = out[i * 4 + 3];
  let src = 0;
  let s = size;
  while (s > 1) {
    const h = s >> 1;
    const dst = src + s * s * 4;
    const alpha = new Float32Array(h * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < h; x++) {
        const i0 = src + ((y * 2) * s + x * 2) * 4;
        const i1 = i0 + 4;
        const i2 = i0 + s * 4;
        const i3 = i2 + 4;
        const o = dst + (y * h + x) * 4;
        out[o] = (out[i0] + out[i1] + out[i2] + out[i3] + 2) >> 2;
        out[o + 1] = (out[i0 + 1] + out[i1 + 1] + out[i2 + 1] + out[i3 + 1] + 2) >> 2;
        out[o + 2] = (out[i0 + 2] + out[i1 + 2] + out[i2 + 2] + out[i3 + 2] + 2) >> 2;
        const p = (y * 2) * s + x * 2;
        alpha[y * h + x] = (prevAlpha[p] + prevAlpha[p + 1] + prevAlpha[p + s] + prevAlpha[p + s + 1]) * 0.25;
      }
    }
    // scale so that the same share of the level passes the cut-off
    let lo = 0.5;
    let hi = 8;
    for (let it = 0; it < 12; it++) {
      const mid = Math.sqrt(lo * hi);
      let pass = 0;
      for (let i = 0; i < alpha.length; i++) if (alpha[i] * mid >= 128) pass++;
      if (pass / alpha.length < target) lo = mid;
      else hi = mid;
    }
    const k = Math.sqrt(lo * hi);
    for (let i = 0; i < alpha.length; i++) out[dst + i * 4 + 3] = Math.min(255, Math.round(alpha[i] * k));
    prevAlpha = alpha;
    src = dst;
    s = h;
  }
  return { size, data: out };
}
