/**
 * Tide prediction for St Helier by harmonic synthesis.
 *
 * Constants: TICON-4 (https://doi.org/10.17882/109129, CC BY 4.0), 33 years of the St Helier
 * gauge (GESLA-4 / BODC). Arguments and nodal corrections follow Schureman (1958). Heights are
 * in metres above the local Jersey datum (Chart Datum + 5.88 m), like everything else here.
 */

type Nodal = '1' | 'M2' | 'K2' | 'K1' | 'O1' | 'J1' | 'OO1' | 'L2' | 'MM' | 'MF' | 'M2K2';

/** name, amplitude (m), phase lag g (deg, UTC), multiples of T s h p p', offset (deg), nodal kind, nodal power */
const CONSTITUENTS: [string, number, number, number, number, number, number, number, number, Nodal, number][] = [
  ['M2', 3.34183, -177.92, 2, -2, 2, 0, 0, 0, 'M2', 1],
  ['S2', 1.30366, -128.21, 2, 0, 0, 0, 0, 0, '1', 0],
  ['N2', 0.65650, 165.23, 2, -3, 2, 1, 0, 0, 'M2', 1],
  ['K2', 0.37027, -130.61, 2, 0, 2, 0, 0, 0, 'K2', 1],
  ['MU2', 0.22239, -162.61, 2, -4, 4, 0, 0, 0, 'M2', 1],
  ['NU2', 0.11387, 149.43, 2, -3, 4, -1, 0, 0, 'M2', 1],
  ['2N2', 0.08783, 149.93, 2, -4, 2, 2, 0, 0, 'M2', 1],
  ['L2', 0.14499, 161.70, 2, -1, 2, -1, 0, 180, 'L2', 1],
  ['LAMBDA2', 0.07837, 144.80, 2, -1, 0, 1, 0, 180, 'M2', 1],
  ['T2', 0.07121, -140.93, 2, 0, -1, 0, 1, 0, '1', 0],
  ['R2', 0.01400, -100.26, 2, 0, 1, 0, -1, 180, '1', 0],
  ['2SM2', 0.06601, 41.24, 2, 2, -2, 0, 0, 0, 'M2', -1],
  ['EP2', 0.05213, -177.23, 2, -5, 4, 1, 0, 0, 'M2', 1],
  ['MKS2', 0.02666, -86.58, 2, -2, 4, 0, 0, 0, 'M2K2', 1],
  ['MA2', 0.02510, 109.23, 2, -2, 1, 0, 0, 0, 'M2', 1],
  ['MB2', 0.01601, -149.13, 2, -2, 3, 0, 0, 0, 'M2', 1],
  ['3N2', 0.00490, 58.28, 2, -5, 2, 3, 0, 0, 'M2', 1],
  ['K1', 0.09288, 97.19, 1, 0, 1, 0, 0, 90, 'K1', 1],
  ['O1', 0.08002, -13.55, 1, -2, 1, 0, 0, -90, 'O1', 1],
  ['P1', 0.03289, 89.90, 1, 0, -1, 0, 0, -90, '1', 0],
  ['Q1', 0.02328, -55.74, 1, -3, 1, 1, 0, -90, 'O1', 1],
  ['J1', 0.00484, 178.40, 1, 1, 1, -1, 0, 90, 'J1', 1],
  ['OO1', 0.00425, -120.13, 1, 2, 1, 0, 0, 90, 'OO1', 1],
  ['2Q1', 0.00402, -100.05, 1, -4, 1, 2, 0, -90, 'O1', 1],
  ['RHO1', 0.00355, -50.13, 1, -3, 3, -1, 0, -90, 'O1', 1],
  ['M3', 0.02568, 174.73, 3, -3, 3, 0, 0, 180, 'M2', 1.5],
  ['M4', 0.19166, -59.39, 4, -4, 4, 0, 0, 0, 'M2', 2],
  ['MS4', 0.14679, -3.28, 4, -2, 2, 0, 0, 0, 'M2', 1],
  ['MN4', 0.07015, -82.49, 4, -5, 4, 1, 0, 0, 'M2', 2],
  ['S4', 0.02155, 81.20, 4, 0, 0, 0, 0, 0, '1', 0],
  ['N4', 0.01384, -102.57, 4, -6, 4, 2, 0, 0, 'M2', 2],
  ['M6', 0.00991, 0.64, 6, -6, 6, 0, 0, 0, 'M2', 3],
  ['2MS6', 0.00823, 49.36, 6, -4, 4, 0, 0, 0, 'M2', 2],
  ['M8', 0.00151, 144.52, 8, -8, 8, 0, 0, 0, 'M2', 4],
  ['MSF', 0.02899, -139.57, 0, 2, -2, 0, 0, 0, 'M2', -1],
  ['MM', 0.01922, -142.65, 0, 1, 0, -1, 0, 0, 'MM', 1],
  ['MF', 0.01900, -147.37, 0, 2, 0, 0, 0, 0, 'MF', 1],
  ['SA', 0.06587, -137.56, 0, 0, 1, 0, 0, 0, '1', 0],
  ['SSA', 0.02773, 117.04, 0, 0, 2, 0, 0, 0, '1', 0],
];

/** mean sea level above the local datum (Ports of Jersey: 6.03 m above Chart Datum) */
export const MEAN_SEA_LEVEL = 0.15;

export const TIDE_LEVELS = { hat: 6.32, mhws: 5.12, mhwn: 2.22, msl: 0.15, mlwn: -1.88, mlws: -4.48, lat: -5.78 };

const RAD = Math.PI / 180;

interface NodalState {
  day: number;
  f: Record<Nodal, number>;
  u: Record<Nodal, number>;
}
let cache: NodalState | null = null;

/** Node factors f and angles u (degrees); they change over 18.6 years, so once a day is plenty. */
function nodal(d: number, p: number): NodalState {
  const day = Math.floor(d);
  if (cache && cache.day === day) return cache;
  const N = (125.0445479 - 0.0529538083 * d) * RAD;
  const eps = 23.4393 * RAD;
  const inc = 5.145 * RAD;
  const I = Math.acos(Math.cos(eps) * Math.cos(inc) - Math.sin(eps) * Math.sin(inc) * Math.cos(N));
  const nu = Math.asin((Math.sin(inc) * Math.sin(N)) / Math.sin(I));
  const xi = N - 2 * Math.atan(0.64412 * Math.tan(N / 2)) - nu;
  const xiW = Math.atan2(Math.sin(xi), Math.cos(xi));
  const sI = Math.sin(I);
  const s2I = Math.sin(2 * I);
  const cH = Math.cos(I / 2);
  const tH = Math.tan(I / 2);
  const nu1 = Math.atan2(s2I * Math.sin(nu), s2I * Math.cos(nu) + 0.3347);
  const nu2 = 0.5 * Math.atan2(sI * sI * Math.sin(2 * nu), sI * sI * Math.cos(2 * nu) + 0.0727);
  const fM2 = cH ** 4 / 0.9154;
  const uM2 = 2 * xiW - 2 * nu;
  const fK2 = Math.sqrt(19.0444 * sI ** 4 + 2.7702 * sI * sI * Math.cos(2 * nu) + 0.0981);
  const uK2 = -2 * nu2;
  const P = p * RAD - xiW;
  const ra = 1 / Math.sqrt(1 - 12 * tH * tH * Math.cos(2 * P) + 36 * tH ** 4);
  const R = Math.atan2(Math.sin(2 * P), 1 / (6 * tH * tH) - Math.cos(2 * P));
  const deg = 1 / RAD;
  cache = {
    day,
    f: {
      '1': 1,
      M2: fM2,
      K2: fK2,
      K1: Math.sqrt(0.8965 * s2I * s2I + 0.6001 * s2I * Math.cos(nu) + 0.1006),
      O1: (sI * cH * cH) / 0.38,
      J1: s2I / 0.7214,
      OO1: (sI * Math.sin(I / 2) ** 2) / 0.0164,
      L2: fM2 * ra,
      MM: (2 / 3 - sI * sI) / 0.5021,
      MF: (sI * sI) / 0.1578,
      M2K2: fM2 * fK2,
    },
    u: {
      '1': 0,
      M2: uM2 * deg,
      K2: uK2 * deg,
      K1: -nu1 * deg,
      O1: (2 * xiW - nu) * deg,
      J1: -nu * deg,
      OO1: (-2 * xiW - nu) * deg,
      L2: (uM2 - R) * deg,
      MM: 0,
      MF: -2 * xiW * deg,
      M2K2: (uM2 + uK2) * deg,
    },
  };
  return cache;
}

/** Still-water level at St Helier (m above the local datum) at a moment given in Unix milliseconds. */
export function tideHeight(unixMs: number): number {
  const d = unixMs / 86400000 - 10957.5; // days since J2000.0 (2000-01-01 12:00 UTC)
  const T = ((unixMs / 3600000) % 24) * 15;
  const s = 218.3164477 + 13.17639648 * d;
  const h = 280.4664567 + 0.98564736 * d;
  const p = 83.3532465 + 0.11140353 * d;
  const p1 = 282.9373 + 0.0000470756 * d;
  const n = nodal(d, p);
  let z = MEAN_SEA_LEVEL;
  for (let i = 0; i < CONSTITUENTS.length; i++) {
    const c = CONSTITUENTS[i];
    const pow = c[10];
    const kind = c[9];
    let f = 1;
    let u = 0;
    if (kind !== '1') {
      const fk = n.f[kind];
      f = pow === 1 ? fk : pow === -1 ? fk : Math.pow(fk, Math.abs(pow));
      u = n.u[kind] * pow;
    }
    const V = c[3] * T + c[4] * s + c[5] * h + c[6] * p + c[7] * p1 + c[8];
    z += f * c[1] * Math.cos((V + u - c[2]) * RAD);
  }
  return z;
}

/** Rate of change (m per hour), handy for "rising / falling". */
export function tideRate(unixMs: number): number {
  return (tideHeight(unixMs + 300000) - tideHeight(unixMs - 300000)) * 6;
}

export interface TideEvent {
  type: 'high' | 'low';
  time: number;
  height: number;
}

/** High and low waters in [from, to] (Unix ms), refined to about a second. */
export function tideEvents(from: number, to: number): TideEvent[] {
  const out: TideEvent[] = [];
  const step = 600000;
  let a = tideHeight(from - step);
  let b = tideHeight(from);
  for (let t = from; t <= to; t += step) {
    const c = tideHeight(t + step);
    if ((b - a) * (c - b) < 0) {
      // golden-section refine inside [t - step, t + step]
      const high = b > a;
      let lo = t - step;
      let hi = t + step;
      for (let k = 0; k < 24; k++) {
        const m1 = lo + (hi - lo) * 0.382;
        const m2 = lo + (hi - lo) * 0.618;
        const better = high ? tideHeight(m1) > tideHeight(m2) : tideHeight(m1) < tideHeight(m2);
        if (better) hi = m2;
        else lo = m1;
      }
      const tm = (lo + hi) / 2;
      out.push({ type: high ? 'high' : 'low', time: tm, height: tideHeight(tm) });
    }
    a = b;
    b = c;
  }
  return out;
}
