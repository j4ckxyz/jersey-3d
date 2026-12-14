/**
 * Procedural trees. A tree is grown from a short description (TreeSpec): a trunk, limbs that
 * each carry a rounded mass of foliage (a "clump" - what gives a real broadleaf crown its
 * cauliflower outline and its gaps of sky), finer branches inside the clumps, and the foliage
 * itself as flat cards showing a leafy branch end (see pipeline/build_foliage.py).
 *
 * Two meshes are made of every tree: a detailed one for close range and a light one (larger
 * cards, no fine branches) for the middle distance. Both use the same layout:
 *   position, normal, uv
 *   data (4 x u8, normalised)   x: 1 on foliage, 0 on bark; y: how much the part sways;
 *                               z: sway phase; w: how shut in it is by the rest of the crown
 * Foliage normals are not the cards' own. Each part of the tree looks out through the crown in
 * twenty directions; the normal is the mean direction in which it sees out ("bent normal") and
 * `w` how little it sees. Lit with those, the sunward lobes of a crown are bright, their
 * undersides and the heart of the tree dark - the modelling that makes a tree read as a volume.
 */

export interface TreeSpec {
  name: string;
  /** index into the kinds of the tree data (pipeline/build_canopy.py) */
  kind: number;
  /** foliage texture sheet in leaf, and bare where the tree drops its leaves */
  foliage: string;
  foliageBare?: string;
  /** design size (m): instances are scaled from this to the measured height and crown radius */
  height: number;
  radius: number;
  /** trunk radius at breast height (m) */
  trunk: number;
  /** where the crown starts, as a fraction of the height */
  crownBase: number;
  /** crown outline: radius (0..1 of `radius`) at a height t (0 = crown base, 1 = top) */
  profile: (t: number) => number;
  /** one stem right to the top (conifers) rather than a trunk that divides into limbs */
  leader: boolean;
  /** stems rising from the ground (shrubs) */
  stems: number;
  clumps: number;
  /** clump radius as a fraction of the crown radius */
  clumpSize: [number, number];
  /** clumps are flattened by this factor (pines carry their foliage in plates) */
  clumpFlat: number;
  /** edge length of a foliage card (m) */
  card: number;
  /** how completely the cards cover the clumps (1 = one layer) */
  cover: number;
  /** bark colour multiplier */
  bark: [number, number, number];
  /** foliage colour multiplier */
  tint: [number, number, number];
  /** limbs droop (< 0) or rise (> 0) */
  lift: number;
  seed: number;
}

export interface TreeMesh {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  data: Uint8Array;
  index: Uint32Array;
  triangles: number;
}

export interface TreeModel {
  spec: TreeSpec;
  near: TreeMesh;
  mid: TreeMesh;
  /** true extents of the near mesh */
  height: number;
  radius: number;
  /** trunk radius at the ground, for collisions */
  trunkRadius: number;
}

type V3 = [number, number, number];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** edge length of one repeat of the bark texture (m) */
const BARK_REPEAT = 1.0;

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  data: number[] = [];
  idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  private vertex(p: V3, n: V3, u: number, v: number, leaf: number, sway: number, phase: number, occ: number): number {
    const i = this.count;
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.data.push(leaf * 255, clamp01(sway) * 255, clamp01(phase) * 255, clamp01(occ) * 255);
    return i;
  }

  /**
   * A branch: rings of `sides` vertices swept along a path. `radii`, `sway` and `occ` are given
   * per path point.
   */
  tube(path: V3[], radii: number[], sides: number, sway: number[], occ: number[], phase: number, v0 = 0): void {
    const n = path.length;
    if (n < 2) return;
    // a frame carried along the path without twisting
    let t0 = norm(sub(path[1], path[0]));
    let side: V3 = Math.abs(t0[1]) < 0.9 ? norm(cross(t0, [0, 1, 0])) : norm(cross(t0, [1, 0, 0]));
    const wraps = Math.max(1, Math.round((2 * Math.PI * radii[0]) / BARK_REPEAT));
    let v = v0;
    const first = this.count;
    for (let i = 0; i < n; i++) {
      const t = norm(i === 0 ? sub(path[1], path[0]) : i === n - 1 ? sub(path[n - 1], path[n - 2]) : sub(path[i + 1], path[i - 1]));
      // rotate the frame from the previous tangent onto this one
      const axis = cross(t0, t);
      const s = len(axis);
      if (s > 1e-5) {
        const c = dot(t0, t);
        const k = norm(axis);
        const kd = dot(k, side);
        const kx = cross(k, side);
        side = norm([side[0] * c + kx[0] * s + k[0] * kd * (1 - c), side[1] * c + kx[1] * s + k[1] * kd * (1 - c), side[2] * c + kx[2] * s + k[2] * kd * (1 - c)]);
      }
      t0 = t;
      const up = cross(t, side);
      if (i > 0) v += len(sub(path[i], path[i - 1])) / BARK_REPEAT;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nv: V3 = [side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa];
        this.vertex(add(path[i], mul(nv, radii[i])), nv, (j / sides) * wraps, v, 0, sway[i], phase, occ[i]);
      }
    }
    const row = sides + 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const a = first + i * row + j;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
  }

  /**
   * A foliage card: `base` is where the twig enters (middle of the lower edge), `dir` the way
   * the twig runs, `across` the card's width direction. `cell` picks one of the four cards of
   * the foliage sheet. With `bend` (radians) the outer half droops, which keeps a spray from
   * reading as a flat sheet when seen edge on. Normal and depth-in-crown are given for the base
   * and for the tip (n0/occ0, n1/occ1), so a spray shades from the inside of the crown outwards.
   */
  card(base: V3, dir: V3, across: V3, size: number, cell: number, n0: V3, n1: V3, sway: number, phase: number, occ0: number, occ1: number, bend = 0): void {
    const half = mul(across, size * 0.5);
    const cx = cell & 1;
    const cy = cell >> 1;
    const e = 0.004; // keep off the neighbouring card
    const u0 = cx * 0.5 + e;
    const u1 = cx * 0.5 + 0.5 - e;
    const vTip = cy * 0.5 + e;
    const vBase = cy * 0.5 + 0.5 - e;
    const a = this.vertex(sub(base, half), n0, u0, vBase, 1, sway, phase, occ0);
    const b = this.vertex(add(base, half), n0, u1, vBase, 1, sway, phase, occ0);
    if (bend === 0) {
      const tip = add(base, mul(dir, size));
      const c = this.vertex(add(tip, half), n1, u1, vTip, 1, sway + 0.08, phase, occ1);
      const d = this.vertex(sub(tip, half), n1, u0, vTip, 1, sway + 0.08, phase, occ1);
      this.idx.push(a, b, c, a, c, d);
      return;
    }
    const face = norm(cross(across, dir));
    const mid = add(base, mul(dir, size * 0.5));
    const tip = add(mid, add(mul(dir, size * 0.5 * Math.cos(bend)), mul(face, size * 0.5 * Math.sin(bend))));
    const vMid = (vTip + vBase) * 0.5;
    const nm = norm(add(n0, n1));
    const om = (occ0 + occ1) * 0.5;
    const c = this.vertex(add(mid, half), nm, u1, vMid, 1, sway + 0.04, phase, om);
    const d = this.vertex(sub(mid, half), nm, u0, vMid, 1, sway + 0.04, phase, om);
    const f = this.vertex(add(tip, half), n1, u1, vTip, 1, sway + 0.1, phase, occ1);
    const g = this.vertex(sub(tip, half), n1, u0, vTip, 1, sway + 0.1, phase, occ1);
    this.idx.push(a, b, c, a, c, d, d, c, f, d, f, g);
  }

  finish(): TreeMesh {
    return {
      position: new Float32Array(this.pos),
      normal: new Float32Array(this.nrm),
      uv: new Float32Array(this.uv),
      data: new Uint8Array(this.data.map((v) => Math.round(v))),
      index: new Uint32Array(this.idx),
      triangles: this.idx.length / 3,
    };
  }
}

function bezier(a: V3, b: V3, c: V3, n: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(lerp3(lerp3(a, b, t), lerp3(b, c, t), t));
  }
  return out;
}

function onSphere(r: () => number): V3 {
  const y = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - y * y));
  return [Math.cos(a) * s, y, Math.sin(a) * s];
}

interface Clump {
  c: V3;
  /** radii of the ellipsoid: horizontal, vertical */
  r: number;
  ry: number;
  phase: number;
  /** index of the limb's clump this one hangs off (itself for a main clump) */
  parent: number;
}

/** directions spread evenly over the sphere, with the weight each has in the light of the sky */
const LOOK: { d: V3; w: number }[] = (() => {
  const out: { d: V3; w: number }[] = [];
  const n = 20;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const s = Math.sqrt(1 - y * y);
    const a = i * 2.39996323;
    // light comes mostly from above; the ground gives back a fraction
    out.push({ d: [Math.cos(a) * s, y, Math.sin(a) * s], w: y > 0 ? 0.55 + 0.45 * y : 0.3 });
  }
  return out;
})();

/** Grow one mesh of a tree. `detail` 1 = close range, 0 = middle distance. */
function grow(spec: TreeSpec, detail: 0 | 1): { mesh: TreeMesh; trunkRadius: number } {
  // the structure comes from one random stream for both meshes, so they are the same tree
  const r = rng(spec.seed * 7919 + 13);
  const rd = rng(spec.seed * 104729 + 71 + detail);
  const b = new Builder();
  const H = spec.height;
  const R = spec.radius;
  const z0 = spec.crownBase * H;
  const crownH = H - z0;
  const crownMid: V3 = [0, z0 + crownH * 0.5, 0];

  // --- trunk(s) ----------------------------------------------------------------------------
  const stems: { path: V3[]; radii: number[] }[] = [];
  const trunkTop = spec.leader ? H * 0.97 : z0 + crownH * (spec.stems > 1 ? 0.45 : 0.5);
  const baseR = spec.trunk * 1.25;
  const steps = 9;
  for (let s = 0; s < spec.stems; s++) {
    const lean = spec.stems > 1 ? 0.25 + 0.2 * r() : 0.02 + 0.03 * r();
    const az = spec.stems > 1 ? (s / spec.stems) * Math.PI * 2 + r() : r() * Math.PI * 2;
    const path: V3[] = [];
    const radii: number[] = [];
    let drift: V3 = [0, 0, 0];
    const startOff = spec.stems > 1 ? 0.12 : 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = -0.5 + t * (trunkTop + 0.5);
      // a trunk wanders a little as it rises, and comes back
      if (i > 0) drift = add(mul(drift, 0.7), [(r() - 0.5) * 0.02 * H, 0, (r() - 0.5) * 0.02 * H]);
      const out = startOff + lean * Math.max(0, y) * 0.6;
      path.push([Math.cos(az) * out + drift[0], y, Math.sin(az) * out + drift[2]]);
      // root flare, then a steady taper
      const flare = 1 + 0.55 * Math.exp(-Math.max(0, y) / 0.5);
      const taper = spec.leader ? 1 - 0.92 * Math.max(0, y / H) : 1 - 0.55 * clamp01(y / trunkTop);
      radii.push((baseR / (spec.stems > 1 ? 1.6 : 1)) * flare * taper);
    }
    stems.push({ path, radii });
  }
  const stemAt = (s: number, y: number): { p: V3; rad: number } => {
    const st = stems[s % stems.length];
    const t = clamp01((y + 0.5) / (trunkTop + 0.5)) * (st.path.length - 1);
    const i = Math.min(st.path.length - 2, Math.floor(t));
    return { p: lerp3(st.path[i], st.path[i + 1], t - i), rad: st.radii[i] + (st.radii[i + 1] - st.radii[i]) * (t - i) };
  };

  // --- clumps: the masses of foliage at the limb ends, each with a lobe or two of its own -----
  const clumps: Clump[] = [];
  const K = spec.clumps;
  const turn = r() * Math.PI * 2;
  for (let k = 0; k < K; k++) {
    const u = (k + 0.5) / K;
    const t = 0.07 + 0.93 * Math.pow(u, 0.85);
    const rho = R * (spec.clumpSize[0] + (spec.clumpSize[1] - spec.clumpSize[0]) * r()) * (1.08 - 0.2 * t);
    const env = spec.profile(t) * R;
    const phi = turn + k * 2.39996 + (r() - 0.5) * 0.7;
    const rc = Math.max(0, env - rho * 0.72) * (0.88 + 0.12 * r());
    const y = z0 + t * Math.max(crownH - rho * spec.clumpFlat * 0.85, crownH * 0.5) + (r() - 0.5) * 0.06 * crownH;
    const c: V3 = [Math.cos(phi) * rc, y, Math.sin(phi) * rc];
    const main = clumps.length;
    clumps.push({ c, r: rho, ry: rho * spec.clumpFlat, phase: r(), parent: main });
    const lobes = r() < 0.55 ? 1 : 2;
    for (let j = 0; j < lobes; j++) {
      const o = onSphere(r);
      const out: V3 = rc > 0.01 ? [c[0] / rc, 0, c[2] / rc] : [o[0], 0, o[2]];
      const d = norm([out[0] * 0.75 + o[0] * 0.7, 0.15 + o[1] * 0.5 * spec.clumpFlat, out[2] * 0.75 + o[2] * 0.7]);
      const rs = rho * (0.46 + 0.18 * r());
      const off = spec.leader ? 0.6 : 0.76;
      const cs: V3 = [c[0] + d[0] * rho * off, c[1] + d[1] * rho * spec.clumpFlat * off, c[2] + d[2] * rho * off];
      // keep it inside the tree's height
      cs[1] = Math.min(cs[1], H - rs * spec.clumpFlat * 0.8);
      clumps.push({ c: cs, r: rs, ry: rs * spec.clumpFlat, phase: r(), parent: main });
    }
  }

  // --- how far each part sees out of the crown -------------------------------------------------
  // the crown as a haze of ellipsoids: the clumps and a heart that fills the middle
  const coreR = R * 0.42 * spec.profile(0.5);
  const solids: { c: V3; r: number; ry: number }[] = [...clumps, { c: crownMid, r: coreR, ry: crownH * 0.3 }];
  const meanR = clumps.reduce((a, c) => a + c.r, 0) / clumps.length;
  const sigma = 2.1 / (2 * meanR);
  const through = (o: V3, d: V3): number => {
    let length = 0;
    for (const e of solids) {
      const ox = (o[0] - e.c[0]) / e.r;
      const oy = (o[1] - e.c[1]) / e.ry;
      const oz = (o[2] - e.c[2]) / e.r;
      const dx = d[0] / e.r;
      const dy = d[1] / e.ry;
      const dz = d[2] / e.r;
      const A = dx * dx + dy * dy + dz * dz;
      const B = ox * dx + oy * dy + oz * dz;
      const C = ox * ox + oy * oy + oz * oz - 1;
      const disc = B * B - A * C;
      if (disc <= 0) continue;
      const q = Math.sqrt(disc);
      const t1 = (-B + q) / A;
      if (t1 <= 0) continue;
      length += t1 - Math.max(0, (-B - q) / A);
    }
    return Math.exp(-sigma * length);
  };
  /** bent normal and how shut in a point is (0 = on the outside, 1 = buried) */
  const outlook = (p: V3): { n: V3; occ: number } => {
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let open = 0;
    let wsum = 0;
    for (const l of LOOK) {
      const t = through(p, l.d) * l.w;
      nx += l.d[0] * t;
      ny += l.d[1] * t;
      nz += l.d[2] * t;
      open += t;
      wsum += l.w;
    }
    // a point on the outside of a crown still has the crown behind it: half the sky is all it can have
    return { n: norm([nx, ny + 1e-4, nz]), occ: 1 - clamp01((open / wsum) * 1.9) };
  };
  const swayOf = (p: V3): number => 0.2 * clamp01(p[1] / H) + 0.6 * clamp01(Math.hypot(p[0], p[2]) / R);
  const occOf = (p: V3): number => outlook(p).occ;

  // --- wood ------------------------------------------------------------------------------------
  stems.forEach((st) => {
    const sides = detail ? (spec.stems > 1 ? 6 : 10) : spec.stems > 1 ? 4 : 6;
    const keep = detail ? st.path : st.path.filter((_, i) => i % 2 === 0 || i === st.path.length - 1);
    const rad = detail ? st.radii : st.radii.filter((_, i) => i % 2 === 0 || i === st.radii.length - 1);
    b.tube(
      keep,
      rad,
      sides,
      keep.map((p) => 0.25 * clamp01(p[1] / H) ** 2),
      keep.map((p) => (p[1] < z0 * 0.8 ? 0 : occOf(p))),
      0,
    );
  });

  const cardSize = spec.card * (detail ? 1 : 1.7);
  const cover = spec.cover * (detail ? 1 : 0.9);

  // the heart of the crown: a few large sprays in deep shade, so that it cannot be seen straight through
  const core = Math.round(spec.clumps * (detail ? 2.2 : 0.9));
  for (let i = 0; i < core; i++) {
    const d = onSphere(rd);
    const f = 0.35 + 0.75 * rd();
    const q: V3 = [d[0] * coreR * f, crownMid[1] + d[1] * crownH * 0.3 * f, d[2] * coreR * f];
    const dir = norm([d[0] + (rd() - 0.5) * 0.8, Math.abs(d[1]) * 0.6 + 0.3, d[2] + (rd() - 0.5) * 0.8]);
    const across = norm(cross(dir, onSphere(rd)));
    const s = spec.card * (detail ? 1.9 : 2.6);
    const o = outlook(q);
    const oc = Math.max(o.occ, 0.8);
    b.card(sub(q, mul(dir, s * 0.5)), dir, across, s, Math.floor(rd() * 4), o.n, o.n, 0.3, rd(), oc, oc);
  }

  const limbEnd: V3[][] = [];
  clumps.forEach((cl, k) => {
    const isMain = cl.parent === k;
    const seg = detail ? 6 : 3;
    let path: V3[];
    let limbR: number;
    if (isMain) {
      // a limb from the trunk to the middle of the clump
      const s = k % stems.length;
      const lowest = Math.max(z0 * 0.9, 0.4);
      let ya = spec.leader ? Math.min(trunkTop - 0.2, cl.c[1] - Math.hypot(cl.c[0], cl.c[2]) * (0.1 + spec.lift * 0.3)) : lowest + (cl.c[1] - lowest) * (0.12 + 0.3 * r());
      ya = Math.max(lowest * 0.8, Math.min(trunkTop, ya));
      const at = stemAt(s, ya);
      const reach = sub(cl.c, at.p);
      const flat: V3 = [reach[0], 0, reach[2]];
      const ctrl = add(at.p, add(mul(flat, 0.55), [0, reach[1] * (0.25 - spec.lift * 0.5), 0]));
      path = bezier(at.p, ctrl, cl.c, seg);
      limbR = Math.max(0.03, Math.min(at.rad * 0.7, at.rad * 0.5 * Math.sqrt(cl.r / (R * spec.clumpSize[1])) + 0.01));
      limbEnd[k] = path;
      b.tube(
        path,
        path.map((_, i) => limbR * (1 - 0.8 * (i / seg)) + 0.012),
        detail ? 6 : 4,
        path.map(swayOf),
        path.map(occOf),
        cl.phase,
      );
    } else {
      // a branch from the limb's end out to the lobe
      const from = limbEnd[cl.parent];
      const a0 = from[from.length - 2];
      const mid = add(lerp3(a0, cl.c, 0.5), [0, cl.r * 0.15, 0]);
      path = bezier(a0, mid, cl.c, detail ? 4 : 2);
      limbR = 0.05 + cl.r * 0.012;
      if (detail) {
        b.tube(
          path,
          path.map((_, i) => limbR * (1 - 0.7 * (i / (path.length - 1))) + 0.008),
          4,
          path.map(swayOf),
          path.map(occOf),
          cl.phase,
        );
      }
    }

    const place = (d: V3, f: number): V3 => [cl.c[0] + d[0] * cl.r * f, cl.c[1] + d[1] * cl.ry * f, cl.c[2] + d[2] * cl.r * f];

    // finer branches reaching into the clump
    if (detail) {
      const nb = isMain ? 4 + Math.floor(rd() * 3) : 2;
      const n = path.length;
      for (let i = 0; i < nb; i++) {
        const d = onSphere(rd);
        if (d[1] < -0.3) d[1] = -d[1];
        const from = path[Math.max(1, n - 2 - (i % 3))];
        const to = place(d, 0.74);
        const mid = add(lerp3(from, to, 0.5), [0, cl.r * 0.12, 0]);
        const p2 = bezier(from, mid, to, 3);
        b.tube(p2, [limbR * 0.3 + 0.012, limbR * 0.22 + 0.01, 0.012, 0.007], 3, p2.map(swayOf), p2.map(occOf), cl.phase);
      }
    }

    // foliage: sprays lying in the clump's surface, and sprays standing out of it that make its outline
    const area = 4 * Math.PI * cl.r * cl.r * (0.5 + 0.5 * spec.clumpFlat);
    const count = Math.max(detail ? 6 : 3, Math.round((cover * area) / (cardSize * cardSize)));
    for (let i = 0; i < count; i++) {
      const d = onSphere(rd);
      if (d[1] < -0.45 && rd() < 0.65) d[1] = -d[1] * 0.6; // little hangs under a clump
      const size = cardSize * (0.85 + 0.3 * rd());
      let base: V3;
      let dir: V3;
      let across: V3;
      let q: V3;
      if (rd() < 0.5) {
        q = place(d, 0.78 + 0.2 * rd());
        // the spray runs upwards and outwards over the surface
        const want: V3 = norm([d[0] * 0.5 + (rd() - 0.5) * 0.9, 0.75 + (rd() - 0.5) * 0.6 + spec.lift, d[2] * 0.5 + (rd() - 0.5) * 0.9]);
        dir = norm(sub(want, mul(d, dot(want, d) * 0.8)));
        across = norm(cross(dir, d));
        base = sub(q, mul(dir, size * 0.5));
      } else {
        // defined by where its tip ends, so the outline is the same whatever the size of the cards
        const tip = place(d, 0.82 + 0.3 * rd());
        dir = norm([d[0] + (rd() - 0.5) * 0.7, d[1] * 0.7 + 0.3 + spec.lift * 0.5 + (rd() - 0.5) * 0.4, d[2] + (rd() - 0.5) * 0.7]);
        across = norm(cross(dir, onSphere(rd)));
        base = sub(tip, mul(dir, size));
        q = sub(tip, mul(dir, size * 0.4));
      }
      // shade at both ends of the spray, with some of the roundness of the clump itself
      const ends: { n: V3; occ: number }[] = [0.12, 0.88].map((f) => {
        const pt = add(base, mul(dir, size * f));
        const o = outlook(pt);
        const fromClump = norm([(pt[0] - cl.c[0]) / cl.r, (pt[1] - cl.c[1]) / cl.ry, (pt[2] - cl.c[2]) / cl.r]);
        return { n: norm([o.n[0] * 0.65 + fromClump[0] * 0.35, o.n[1] * 0.65 + fromClump[1] * 0.35, o.n[2] * 0.65 + fromClump[2] * 0.35]), occ: o.occ };
      });
      b.card(base, dir, across, size, Math.floor(rd() * 4), ends[0].n, ends[1].n, swayOf(q), cl.phase, ends[0].occ, ends[1].occ, detail ? (rd() - 0.25) * 0.9 : 0);
    }
  });

  return { mesh: b.finish(), trunkRadius: baseR * 1.3 };
}

export function buildTree(spec: TreeSpec): TreeModel {
  const near = grow(spec, 1);
  const mid = grow(spec, 0);
  let h = 0;
  let rad = 0;
  const p = near.mesh.position;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] > h) h = p[i + 1];
    const d = Math.hypot(p[i], p[i + 2]);
    if (d > rad) rad = d;
  }
  return { spec, near: near.mesh, mid: mid.mesh, height: h, radius: rad, trunkRadius: near.trunkRadius };
}

// --- the trees of Jersey ---------------------------------------------------------------------

const dome = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * Math.pow(t, 0.85) - 1) ** 2)) * 0.92 + 0.08 * (1 - t);
const tallDome = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * Math.pow(t, 1.1) - 1) ** 2));
const umbrella = (t: number): number => Math.min(1, 0.35 + 1.1 * t) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 5)));
const cone = (t: number): number => Math.min(1, t / 0.12) * Math.pow(Math.max(0, 1 - t), 0.6) * 0.95 + 0.05;
const bush = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * Math.pow(t, 0.7) - 1) ** 2)) * 0.85 + 0.15 * (1 - t);

/** kinds of the tree data: 0 broadleaf, 1 shrub, 2 holm oak, 3 pine, 4 cypress */
export const TREE_SPECS: TreeSpec[] = [
  // pedunculate oak, open grown: broad and low
  { name: 'oak', kind: 0, foliage: 'oak', foliageBare: 'oak_bare', height: 15, radius: 6.6, trunk: 0.38, crownBase: 0.2, profile: dome, leader: false, stems: 1, clumps: 14, clumpSize: [0.36, 0.48], clumpFlat: 0.85, card: 1.15, cover: 1.3, bark: [1.7, 1.75, 2.0], tint: [1, 1, 1], lift: 0, seed: 11 },
  // oak in a stand: taller, a clear bole
  { name: 'oak_tall', kind: 0, foliage: 'oak', foliageBare: 'oak_bare', height: 17, radius: 5.0, trunk: 0.32, crownBase: 0.36, profile: tallDome, leader: false, stems: 1, clumps: 12, clumpSize: [0.38, 0.52], clumpFlat: 0.9, card: 1.1, cover: 1.3, bark: [1.7, 1.75, 2.0], tint: [0.96, 1, 0.95], lift: 0.1, seed: 23 },
  // sycamore: a dense, heavy dome of big leaves
  { name: 'sycamore', kind: 0, foliage: 'sycamore', foliageBare: 'sycamore_bare', height: 16, radius: 6.0, trunk: 0.35, crownBase: 0.22, profile: tallDome, leader: false, stems: 1, clumps: 14, clumpSize: [0.38, 0.5], clumpFlat: 0.95, card: 1.4, cover: 1.35, bark: [2.3, 2.5, 3.1], tint: [0.95, 1, 1], lift: 0.05, seed: 37 },
  // elm, ash, sweet chestnut: tall and narrower, lighter foliage
  { name: 'elm', kind: 0, foliage: 'elm', foliageBare: 'elm_bare', height: 18, radius: 4.8, trunk: 0.3, crownBase: 0.3, profile: tallDome, leader: false, stems: 1, clumps: 13, clumpSize: [0.36, 0.5], clumpFlat: 1.05, card: 1.1, cover: 1.25, bark: [1.6, 1.7, 2.0], tint: [1.04, 1.02, 0.95], lift: 0.2, seed: 41 },
  // hawthorn, blackthorn, elder: the hedgerow
  { name: 'thorn', kind: 1, foliage: 'shrub', foliageBare: 'shrub_bare', height: 5, radius: 2.7, trunk: 0.09, crownBase: 0.1, profile: bush, leader: false, stems: 3, clumps: 8, clumpSize: [0.42, 0.58], clumpFlat: 0.9, card: 0.9, cover: 1.3, bark: [1.15, 1.2, 1.45], tint: [1, 1, 1], lift: 0.1, seed: 53 },
  { name: 'thorn_tall', kind: 1, foliage: 'shrub', foliageBare: 'shrub_bare', height: 6, radius: 2.4, trunk: 0.1, crownBase: 0.16, profile: bush, leader: false, stems: 2, clumps: 7, clumpSize: [0.44, 0.6], clumpFlat: 1.0, card: 0.9, cover: 1.25, bark: [1.15, 1.2, 1.45], tint: [0.95, 1.02, 0.92], lift: 0.2, seed: 67 },
  // holm oak: evergreen, a dense dark dome down to head height
  { name: 'holm', kind: 2, foliage: 'holm', height: 13, radius: 5.8, trunk: 0.34, crownBase: 0.16, profile: dome, leader: false, stems: 1, clumps: 15, clumpSize: [0.36, 0.5], clumpFlat: 0.9, card: 1.0, cover: 1.5, bark: [1.0, 1.05, 1.3], tint: [1, 1, 1], lift: 0.05, seed: 71 },
  { name: 'holm_tall', kind: 2, foliage: 'holm', height: 15, radius: 5.0, trunk: 0.32, crownBase: 0.26, profile: tallDome, leader: false, stems: 1, clumps: 13, clumpSize: [0.38, 0.52], clumpFlat: 0.95, card: 1.0, cover: 1.5, bark: [1.0, 1.05, 1.3], tint: [0.95, 1, 1], lift: 0.1, seed: 83 },
  // Monterey and maritime pine: a bare bole and plates of needles
  { name: 'pine', kind: 3, foliage: 'pine', height: 19, radius: 5.4, trunk: 0.3, crownBase: 0.52, profile: umbrella, leader: true, stems: 1, clumps: 10, clumpSize: [0.36, 0.5], clumpFlat: 0.42, card: 1.3, cover: 1.35, bark: [1.9, 1.5, 1.65], tint: [1, 1, 1], lift: -0.05, seed: 97 },
  { name: 'pine_broad', kind: 3, foliage: 'pine', height: 16, radius: 6.4, trunk: 0.34, crownBase: 0.45, profile: umbrella, leader: true, stems: 1, clumps: 11, clumpSize: [0.34, 0.48], clumpFlat: 0.4, card: 1.3, cover: 1.35, bark: [1.9, 1.5, 1.65], tint: [0.96, 1, 0.94], lift: -0.1, seed: 101 },
  // Monterey cypress: dense, dark, broad at the base
  { name: 'cypress', kind: 4, foliage: 'cypress', height: 16, radius: 5.0, trunk: 0.34, crownBase: 0.1, profile: cone, leader: true, stems: 1, clumps: 16, clumpSize: [0.34, 0.46], clumpFlat: 0.8, card: 1.2, cover: 1.5, bark: [1.5, 1.35, 1.65], tint: [1, 1, 1], lift: 0.15, seed: 113 },
];
