/**
 * Jersey Transverse Mercator (EPSG:3109) <-> WGS84/ETRS89, and the engine's world frame.
 *
 * World frame (metres, true scale - JTM's scale factor is 0.9999999 so distances are
 * accurate to better than 1 part in a million anywhere on the island):
 *   x = easting  - 40 000   (east positive)
 *   y = height above Jersey datum / mean sea level (up positive)
 *   z = 70 000 - northing   (south positive, so that the frame is right-handed with y up)
 * The world origin is the JTM projection origin, 49.225 N 2.135 W, near the middle of the island.
 */

const A_AXIS = 6378137.0; // GRS80
const INV_F = 298.257222101;
const F = 1 / INV_F;
const N3 = F / (2 - F);
const N3_2 = N3 * N3;
const N3_3 = N3_2 * N3;
const A_RECT = (A_AXIS / (1 + N3)) * (1 + N3_2 / 4 + (N3_2 * N3_2) / 64);

const ALPHA = [N3 / 2 - (2 * N3_2) / 3 + (5 * N3_3) / 16, (13 * N3_2) / 48 - (3 * N3_3) / 5, (61 * N3_3) / 240];
const BETA = [N3 / 2 - (2 * N3_2) / 3 + (37 * N3_3) / 96, N3_2 / 48 + N3_3 / 15, (17 * N3_3) / 480];
const DELTA = [2 * N3 - (2 * N3_2) / 3 - 2 * N3_3, (7 * N3_2) / 3 - (8 * N3_3) / 5, (56 * N3_3) / 15];

export const JTM = { lat0: 49.225, lon0: -2.135, k0: 0.9999999, fe: 40000, fn: 70000 } as const;
export const WORLD_ORIGIN = { e: 40000, n: 70000 } as const;

/** Root tile of the terrain quadtree, in JTM metres: a 32 768 m square. */
export const ROOT = { e0: 26000, n0: 52000, size: 32768 } as const;

const DEG = Math.PI / 180;
const C_CONF = (2 * Math.sqrt(N3)) / (1 + N3);

function conformalT(phi: number): number {
  const s = Math.sin(phi);
  return Math.sinh(Math.atanh(s) - C_CONF * Math.atanh(C_CONF * s));
}

function xiOfLat(phi: number): number {
  const xi = Math.atan(conformalT(phi));
  let v = xi;
  for (let j = 0; j < 3; j++) v += ALPHA[j] * Math.sin(2 * (j + 1) * xi);
  return v;
}

const XI0 = xiOfLat(JTM.lat0 * DEG);

export function llToJtm(lat: number, lon: number): [number, number] {
  const t = conformalT(lat * DEG);
  const dl = (lon - JTM.lon0) * DEG;
  const xiP = Math.atan2(t, Math.cos(dl));
  const etaP = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let xi = xiP;
  let eta = etaP;
  for (let j = 0; j < 3; j++) {
    const k = 2 * (j + 1);
    xi += ALPHA[j] * Math.sin(k * xiP) * Math.cosh(k * etaP);
    eta += ALPHA[j] * Math.cos(k * xiP) * Math.sinh(k * etaP);
  }
  return [JTM.fe + JTM.k0 * A_RECT * eta, JTM.fn + JTM.k0 * A_RECT * (xi - XI0)];
}

export function jtmToLl(e: number, n: number): [number, number] {
  const xi = (n - JTM.fn) / (JTM.k0 * A_RECT) + XI0;
  const eta = (e - JTM.fe) / (JTM.k0 * A_RECT);
  let xiP = xi;
  let etaP = eta;
  for (let j = 0; j < 3; j++) {
    const k = 2 * (j + 1);
    xiP -= BETA[j] * Math.sin(k * xi) * Math.cosh(k * eta);
    etaP -= BETA[j] * Math.cos(k * xi) * Math.sinh(k * eta);
  }
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  let phi = chi;
  for (let j = 0; j < 3; j++) phi += DELTA[j] * Math.sin(2 * (j + 1) * chi);
  const lam = Math.atan2(Math.sinh(etaP), Math.cos(xiP));
  return [phi / DEG, JTM.lon0 + lam / DEG];
}

export function llToWorld(lat: number, lon: number): { x: number; z: number } {
  const [e, n] = llToJtm(lat, lon);
  return { x: e - WORLD_ORIGIN.e, z: WORLD_ORIGIN.n - n };
}

export function worldToLl(x: number, z: number): { lat: number; lon: number } {
  const [lat, lon] = jtmToLl(x + WORLD_ORIGIN.e, WORLD_ORIGIN.n - z);
  return { lat, lon };
}

export function worldToJtm(x: number, z: number): [number, number] {
  return [x + WORLD_ORIGIN.e, WORLD_ORIGIN.n - z];
}

export function jtmToWorld(e: number, n: number): { x: number; z: number } {
  return { x: e - WORLD_ORIGIN.e, z: WORLD_ORIGIN.n - n };
}

/** Geographic centre used for astronomy (sun, moon, stars, tides). */
export const JERSEY_LAT = 49.2144;
export const JERSEY_LON = -2.1313;
