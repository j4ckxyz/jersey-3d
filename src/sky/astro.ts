/**
 * Low-precision but well-behaved ephemerides for the Sun and Moon (Meeus, "Astronomical
 * Algorithms" ch. 25 / 47 simplified; errors ~0.01 deg for the Sun and ~0.3 deg for the Moon),
 * which is far finer than anything visible in a rendered sky.
 *
 * All directions are returned in the engine's world frame: x east, y up, z south.
 */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export interface CelestialPos {
  /** altitude above the horizon, radians (geometric, i.e. without refraction) */
  altitude: number;
  /** apparent altitude including atmospheric refraction, radians */
  apparentAltitude: number;
  /** azimuth from north, clockwise through east, radians */
  azimuth: number;
  rightAscension: number;
  declination: number;
  /** unit vector towards the body in world space (uses the apparent altitude) */
  dir: [number, number, number];
}

export interface MoonPos extends CelestialPos {
  /** illuminated fraction of the disc 0..1 */
  illumination: number;
  /** phase angle Sun-Moon-Earth, radians (0 = full, pi = new) */
  phaseAngle: number;
  /** distance in km */
  distance: number;
  /** angular radius in radians */
  angularRadius: number;
}

function norm360(d: number): number {
  return ((d % 360) + 360) % 360;
}

export function julianDay(unixMs: number): number {
  return unixMs / 86400000 + 2440587.5;
}

/** Greenwich mean sidereal time in radians. */
export function gmst(unixMs: number): number {
  const jd = julianDay(unixMs);
  const t = (jd - 2451545.0) / 36525;
  const deg = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * t * t - (t * t * t) / 38710000;
  return norm360(deg) * DEG;
}

/** Bennett/Saemundsson refraction: apparent altitude from true altitude (radians). */
export function refract(trueAlt: number): number {
  const hDeg = trueAlt / DEG;
  if (hDeg < -2.5) return trueAlt;
  // Saemundsson's formula, arc-minutes
  const r = 1.02 / Math.tan((hDeg + 10.3 / (hDeg + 5.11)) * DEG);
  return trueAlt + (Math.max(r, 0) / 60) * DEG;
}

function horizontal(ra: number, dec: number, unixMs: number, latDeg: number, lonDeg: number) {
  const lst = gmst(unixMs) + lonDeg * DEG;
  const h = lst - ra;
  const phi = latDeg * DEG;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const north = Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(h);
  const east = -Math.cos(dec) * Math.sin(h);
  let azimuth = Math.atan2(east, north);
  if (azimuth < 0) azimuth += TAU;
  return { altitude, azimuth };
}

function toDir(altitude: number, azimuth: number): [number, number, number] {
  const c = Math.cos(altitude);
  return [c * Math.sin(azimuth), Math.sin(altitude), -c * Math.cos(azimuth)];
}

function sunEcliptic(unixMs: number) {
  const jd = julianDay(unixMs);
  const t = (jd - 2451545.0) / 36525;
  const l0 = norm360(280.46646 + 36000.76983 * t + 0.0003032 * t * t);
  const m = norm360(357.52911 + 35999.05029 * t - 0.0001537 * t * t) * DEG;
  const e = 0.016708634 - 0.000042037 * t - 0.0000001267 * t * t;
  const c =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(m) +
    (0.019993 - 0.000101 * t) * Math.sin(2 * m) +
    0.000289 * Math.sin(3 * m);
  const trueLong = l0 + c;
  const omega = (125.04 - 1934.136 * t) * DEG;
  const lambda = (trueLong - 0.00569 - 0.00478 * Math.sin(omega)) * DEG;
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * DEG;
  const nu = m + c * DEG;
  const dist = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(nu)); // AU
  return { lambda, eps, dist, t };
}

export function sunPosition(unixMs: number, latDeg: number, lonDeg: number): CelestialPos {
  const { lambda, eps } = sunEcliptic(unixMs);
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const { altitude, azimuth } = horizontal(ra, dec, unixMs, latDeg, lonDeg);
  const apparentAltitude = refract(altitude);
  return { altitude, apparentAltitude, azimuth, rightAscension: ra, declination: dec, dir: toDir(apparentAltitude, azimuth) };
}

export function moonPosition(unixMs: number, latDeg: number, lonDeg: number): MoonPos {
  const jd = julianDay(unixMs);
  const t = (jd - 2451545.0) / 36525;
  const s = (d: number) => Math.sin(d * DEG);
  const c = (d: number) => Math.cos(d * DEG);
  const lambdaDeg =
    218.32 +
    481267.881 * t +
    6.29 * s(135.0 + 477198.87 * t) -
    1.27 * s(259.3 - 413335.36 * t) +
    0.66 * s(235.7 + 890534.22 * t) +
    0.21 * s(269.9 + 954397.74 * t) -
    0.19 * s(357.5 + 35999.05 * t) -
    0.11 * s(186.5 + 966404.03 * t);
  const betaDeg =
    5.13 * s(93.3 + 483202.02 * t) +
    0.28 * s(228.2 + 960400.89 * t) -
    0.28 * s(318.3 + 6003.15 * t) -
    0.17 * s(217.6 - 407332.21 * t);
  const parallaxDeg =
    0.9508 +
    0.0518 * c(135.0 + 477198.87 * t) +
    0.0095 * c(259.3 - 413335.36 * t) +
    0.0078 * c(235.7 + 890534.22 * t) +
    0.0028 * c(269.9 + 954397.74 * t);
  const lambda = norm360(lambdaDeg) * DEG;
  const beta = betaDeg * DEG;
  const sun = sunEcliptic(unixMs);
  const eps = sun.eps;
  const ra = Math.atan2(Math.sin(lambda) * Math.cos(eps) - Math.tan(beta) * Math.sin(eps), Math.cos(lambda));
  const dec = Math.asin(Math.sin(beta) * Math.cos(eps) + Math.cos(beta) * Math.sin(eps) * Math.sin(lambda));
  const hz = horizontal(ra, dec, unixMs, latDeg, lonDeg);
  const parallax = parallaxDeg * DEG;
  // topocentric correction (the Moon is close enough for parallax of up to ~1 deg)
  const altitude = hz.altitude - Math.asin(Math.sin(parallax) * Math.cos(hz.altitude));
  const apparentAltitude = refract(altitude);
  const distance = 6378.14 / Math.sin(parallax);
  // elongation and phase
  const cosElong = Math.cos(beta) * Math.cos(lambda - sun.lambda);
  const elong = Math.acos(Math.max(-1, Math.min(1, cosElong)));
  const sunDistKm = sun.dist * 149597870.7;
  const phaseAngle = Math.atan2(sunDistKm * Math.sin(elong), distance - sunDistKm * Math.cos(elong));
  const illumination = (1 + Math.cos(phaseAngle)) / 2;
  return {
    altitude,
    apparentAltitude,
    azimuth: hz.azimuth,
    rightAscension: ra,
    declination: dec,
    dir: toDir(apparentAltitude, hz.azimuth),
    illumination,
    phaseAngle,
    distance,
    angularRadius: Math.asin(1737.4 / distance),
  };
}

/**
 * Rotation that takes equatorial J2000-ish unit vectors (x to RA 0h, z to the north celestial pole)
 * into the world frame (x east, y up, z south) for the given instant and place.
 * Returned as a column-major 3x3 matrix (9 numbers) suitable for THREE.Matrix3.fromArray.
 */
export function equatorialToWorld(unixMs: number, latDeg: number, lonDeg: number): number[] {
  const lst = gmst(unixMs) + lonDeg * DEG;
  const phi = latDeg * DEG;
  const sl = Math.sin(lst);
  const cl = Math.cos(lst);
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  // For a star at (ra, dec): hour angle h = lst - ra.
  // east  = -cos(dec) sin(h) ; north = sin(dec) cos(phi) - cos(dec) sin(phi) cos(h) ; up = sin(dec) sin(phi) + cos(dec) cos(phi) cos(h)
  // with equatorial vector e = (cos dec cos ra, cos dec sin ra, sin dec):
  //   cos dec cos h = e.x cl + e.y sl ;  cos dec sin h = e.x sl - e.y cl
  const east = [-sl, cl, 0];
  const north = [-sp * cl, -sp * sl, cp];
  const up = [cp * cl, cp * sl, sp];
  // world = (east, up, -north) ; rows of the matrix are east, up, -north
  const rows = [east, up, [-north[0], -north[1], -north[2]]];
  // column-major
  return [rows[0][0], rows[1][0], rows[2][0], rows[0][1], rows[1][1], rows[2][1], rows[0][2], rows[1][2], rows[2][2]];
}

/** Sunrise / sunset (upper limb with standard refraction) for the UTC day containing unixMs. Returns ms or null. */
export function sunTimes(unixMs: number, latDeg: number, lonDeg: number): { rise: number | null; set: number | null; noon: number } {
  const dayStart = Math.floor(unixMs / 86400000) * 86400000;
  const h0 = -0.833 * DEG;
  let rise: number | null = null;
  let set: number | null = null;
  let noon = dayStart;
  let best = -Infinity;
  let prev = sunPosition(dayStart, latDeg, lonDeg).altitude - h0;
  const step = 5 * 60000;
  for (let ms = dayStart + step; ms <= dayStart + 86400000; ms += step) {
    const alt = sunPosition(ms, latDeg, lonDeg).altitude;
    if (alt > best) {
      best = alt;
      noon = ms;
    }
    const cur = alt - h0;
    if (prev < 0 && cur >= 0) rise = ms - step + (step * -prev) / (cur - prev);
    if (prev >= 0 && cur < 0) set = ms - step + (step * prev) / (prev - cur);
    prev = cur;
  }
  return { rise, set, noon };
}
