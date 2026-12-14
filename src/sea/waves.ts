/**
 * Sea state: turns a wind (speed, direction, fetch) and a swell into sets of sine components
 * for the wave cascades. Each cascade is a periodic patch of water of a given size carrying
 * one band of wavelengths; summing a few patches of unrelated sizes hides the repetition.
 *
 * Wind sea: JONSWAP spectrum, capped at the fully developed (Pierson-Moskowitz) sea, with
 * Mitsuyasu directional spreading. Energy is conserved: the components of a cascade share the
 * variance of its band equally and are placed by importance sampling.
 */

export interface WaveComponent {
  kx: number;
  kz: number;
  amp: number;
  omega: number;
  phase: number;
}

export interface WaveCascade {
  /** patch edge length (m) */
  length: number;
  /** wavelength band carried (m) */
  minLambda: number;
  maxLambda: number;
  waves: WaveComponent[];
  /** variance of elevation (m^2) and of slope carried by this cascade */
  variance: number;
  slopeVariance: number;
  /** horizontal displacement factor (sharpens crests) */
  chop: number;
}

export interface SeaState {
  cascades: WaveCascade[];
  /** significant wave height (m) */
  hs: number;
  /** total mean-square slope */
  slopeVariance: number;
  windSpeed: number;
}

export interface SeaOptions {
  /** wind velocity, world xz (m/s): the direction the wind blows towards */
  windX: number;
  windZ: number;
  /** distance the wind has blown over water (m) */
  fetch?: number;
  /** swell: significant height (m), period (s), direction of travel (world xz, any length) */
  swellHeight?: number;
  swellPeriod?: number;
  swellX?: number;
  swellZ?: number;
  components?: number;
  cascades?: number;
}

const GRAV = 9.81;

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

function lnGamma(x: number): number {
  // Lanczos
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Patch sizes are mutually non-commensurate so the combined pattern does not visibly repeat. */
const PATCH = [397, 59, 9.7, 1.57];

export function buildSeaState(o: SeaOptions): SeaState {
  const U = Math.max(0.5, Math.hypot(o.windX, o.windZ));
  const windDir = Math.atan2(o.windZ, o.windX);
  const fetch = o.fetch ?? 80000;
  const nComp = o.components ?? 28;
  const nCasc = Math.min(o.cascades ?? 4, PATCH.length);

  // peak frequency and Phillips constant: fetch-limited JONSWAP, limited by the fully developed sea
  const wpFetch = 22 * Math.cbrt((GRAV * GRAV) / (U * fetch));
  const wpFull = (0.877 * GRAV) / U;
  const developed = wpFetch <= wpFull;
  const wp = Math.max(wpFetch, wpFull);
  const alpha = developed ? 0.0081 : Math.max(0.0081, 0.076 * Math.pow((U * U) / (fetch * GRAV), 0.22));
  const gamma = developed ? 1.0 : 3.3;

  const swellH = o.swellHeight ?? 0;
  const swellT = o.swellPeriod ?? 9;
  const swellW = (2 * Math.PI) / swellT;
  const swellDir = Math.atan2(o.swellZ ?? 0, o.swellX ?? 1);
  const swellM0 = (swellH / 4) ** 2;
  const swellSig = swellW * 0.07;

  /** directional wavenumber spectrum (m^4): variance per unit kx kz */
  const psi = (kx: number, kz: number): number => {
    const k = Math.hypot(kx, kz);
    // gravity-capillary dispersion
    const w = Math.sqrt(GRAV * k + 7.4e-5 * k * k * k);
    const dwdk = (GRAV + 3 * 7.4e-5 * k * k) / (2 * w);
    const theta = Math.atan2(kz, kx);
    // wind sea
    const sig = w <= wp ? 0.07 : 0.09;
    const r = Math.exp(-((w - wp) ** 2) / (2 * sig * sig * wp * wp));
    let S = ((alpha * GRAV * GRAV) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(gamma, r);
    // short waves die out against viscosity: roll off below ~1 cm
    S *= Math.exp(-((k / 600) ** 2));
    const sSpread = Math.max(1, w <= wp ? 12 * Math.pow(w / wp, 5) : 12 * Math.pow(w / wp, -2.5));
    const norm = Math.exp(lnGamma(sSpread + 1) - lnGamma(sSpread + 0.5)) / (2 * Math.sqrt(Math.PI));
    let dth = theta - windDir;
    dth = Math.atan2(Math.sin(dth), Math.cos(dth));
    const D = norm * Math.pow(Math.max(Math.cos(dth / 2), 0) ** 2, sSpread);
    let e = (S * dwdk * D) / k;
    // swell: narrow in frequency and direction
    if (swellM0 > 0) {
      const Ss = (swellM0 / (swellSig * Math.sqrt(2 * Math.PI))) * Math.exp(-((w - swellW) ** 2) / (2 * swellSig * swellSig));
      const ss = 60;
      const ns = Math.exp(lnGamma(ss + 1) - lnGamma(ss + 0.5)) / (2 * Math.sqrt(Math.PI));
      let d2 = theta - swellDir;
      d2 = Math.atan2(Math.sin(d2), Math.cos(d2));
      e += (Ss * dwdk * ns * Math.pow(Math.max(Math.cos(d2 / 2), 0) ** 2, ss)) / k;
    }
    return e;
  };

  const rnd = mulberry32(20261214);
  const cascades: WaveCascade[] = [];
  let m0 = 0;
  let mss = 0;
  for (let c = 0; c < nCasc; c++) {
    const L = PATCH[c];
    const dk = (2 * Math.PI) / L;
    // lattice band: 3..30 cells per patch, i.e. wavelengths L/30 .. L/3; neighbours overlap slightly less than they would double-count
    const nMin = c === 0 ? 2 : 4;
    const nMax = 30;
    const lo = c === 0 ? 0 : (2 * Math.PI) / (PATCH[c - 1] / 30); // do not repeat what the coarser cascade carries
    const pts: { kx: number; kz: number; e: number }[] = [];
    let total = 0;
    let slope = 0;
    for (let m = -nMax; m <= nMax; m++) {
      for (let n = -nMax; n <= nMax; n++) {
        const kx = m * dk;
        const kz = n * dk;
        const k = Math.hypot(kx, kz);
        if (k < nMin * dk || k > nMax * dk || k <= lo) continue;
        const e = psi(kx, kz) * dk * dk;
        if (!(e > 0)) continue;
        pts.push({ kx, kz, e });
        total += e;
        slope += e * k * k;
      }
    }
    const waves: WaveComponent[] = [];
    if (total > 0) {
      // systematic importance sampling on the cumulative energy
      const start = rnd();
      let acc = 0;
      let j = 0;
      for (const p of pts) {
        acc += p.e;
        while (j < nComp && ((j + start) / nComp) * total <= acc) {
          const k = Math.hypot(p.kx, p.kz);
          waves.push({ kx: p.kx, kz: p.kz, amp: Math.sqrt((2 * total) / nComp), omega: Math.sqrt(GRAV * k + 7.4e-5 * k * k * k), phase: rnd() * 2 * Math.PI });
          j++;
        }
      }
    }
    while (waves.length < nComp) waves.push({ kx: dk * nMin, kz: 0, amp: 0, omega: 1, phase: 0 });
    // the sampled set's own slope variance (what the textures will really carry)
    let sv = 0;
    for (const w of waves) sv += 0.5 * w.amp * w.amp * (w.kx * w.kx + w.kz * w.kz);
    cascades.push({ length: L, minLambda: L / nMax, maxLambda: L / nMin, waves, variance: total, slopeVariance: sv, chop: c === 3 ? 0.4 : 0.85 });
    m0 += total;
    mss += sv;
    void slope;
  }
  return { cascades, hs: 4 * Math.sqrt(m0), slopeVariance: mss, windSpeed: U };
}
