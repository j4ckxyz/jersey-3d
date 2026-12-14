/**
 * Physically based atmosphere after Hillaire, "A Scalable and Production Ready Sky and
 * Atmosphere Rendering Technique" (EGSR 2020): transmittance LUT, multiple-scattering LUT and a
 * sky-view LUT. Distances are in kilometres, coefficients in 1/km.
 */

export const ATMOSPHERE_COMMON = /* glsl */ `
#ifndef PI
#define PI 3.14159265358979323846
#endif
const float AT_RG = 6360.0;
const float AT_RA = 6460.0;
const float AT_H = 1136.6617790706258; // sqrt(Ra^2 - Rg^2)
const float AT_RAYLEIGH_H = 8.0;
const float AT_MIE_H = 1.2;

uniform vec3 uRayleighScat;   // 1/km at sea level
uniform float uMieScat;       // 1/km at sea level
uniform float uMieAbs;        // 1/km at sea level
uniform float uMieG;
uniform vec3 uOzoneAbs;       // 1/km at the layer peak
uniform vec3 uGroundAlbedo;

float atSafeSqrt(float x) { return sqrt(max(x, 0.0)); }

void atMedium(float h, out vec3 rayleighS, out float mieS, out vec3 extinction) {
  h = max(h, 0.0);
  float dR = exp(-h / AT_RAYLEIGH_H);
  float dM = exp(-h / AT_MIE_H);
  float dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  rayleighS = uRayleighScat * dR;
  mieS = uMieScat * dM;
  extinction = rayleighS + vec3(mieS + uMieAbs * dM) + uOzoneAbs * dO;
}

// Distance along a ray to a sphere centred on the planet centre. -1 when there is no hit.
float atRaySphere(vec3 ro, vec3 rd, float rad) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - rad * rad;
  if (c > 0.0 && b > 0.0) return -1.0;
  float disc = b * b - c;
  if (disc < 0.0) return -1.0;
  if (c < 0.0) return -b + sqrt(disc);
  return -b - sqrt(disc);
}

float atDistToTop(float r, float mu) {
  float disc = r * r * (mu * mu - 1.0) + AT_RA * AT_RA;
  return max(0.0, -r * mu + atSafeSqrt(disc));
}

float atRayleighPhase(float c) { return (3.0 / (16.0 * PI)) * (1.0 + c * c); }

// Cornette-Shanks phase function
float atMiePhase(float c, float g) {
  float g2 = g * g;
  float num = 3.0 * (1.0 - g2) * (1.0 + c * c);
  float den = 8.0 * PI * (2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5);
  return num / den;
}

vec2 atTransmittanceUv(float r, float mu) {
  float rho = atSafeSqrt(r * r - AT_RG * AT_RG);
  float d = atDistToTop(r, mu);
  float dMin = AT_RA - r;
  float dMax = rho + AT_H;
  float xMu = (d - dMin) / (dMax - dMin);
  float xR = rho / AT_H;
  return vec2(0.5 / 256.0 + xMu * (1.0 - 1.0 / 256.0), 0.5 / 64.0 + xR * (1.0 - 1.0 / 64.0));
}

void atTransmittanceRMu(vec2 uv, out float r, out float mu) {
  float xMu = clamp((uv.x - 0.5 / 256.0) / (1.0 - 1.0 / 256.0), 0.0, 1.0);
  float xR = clamp((uv.y - 0.5 / 64.0) / (1.0 - 1.0 / 64.0), 0.0, 1.0);
  float rho = AT_H * xR;
  r = sqrt(rho * rho + AT_RG * AT_RG);
  float dMin = AT_RA - r;
  float dMax = rho + AT_H;
  float d = dMin + xMu * (dMax - dMin);
  mu = d == 0.0 ? 1.0 : (AT_H * AT_H - rho * rho - d * d) / (2.0 * r * d);
  mu = clamp(mu, -1.0, 1.0);
}
`;

export const ATMOSPHERE_LUT_ACCESS = /* glsl */ `
uniform sampler2D uTransmittanceLUT;
uniform sampler2D uMultiScatterLUT;

// Transmittance from a point at radius r towards direction with cosine mu to the top of the
// atmosphere; zero when the planet is in the way (with a soft edge the size of the solar disc).
vec3 atTransmittanceToSun(float r, float mu) {
  float muHorizon = -atSafeSqrt(1.0 - (AT_RG * AT_RG) / (r * r));
  float vis = smoothstep(-0.0047, 0.0047, mu - muHorizon);
  if (vis <= 0.0) return vec3(0.0);
  return texture2D(uTransmittanceLUT, atTransmittanceUv(r, max(mu, muHorizon))).rgb * vis;
}

vec3 atMultiScatter(float r, float muSun) {
  vec2 uv = vec2(muSun * 0.5 + 0.5, clamp((r - AT_RG) / (AT_RA - AT_RG), 0.0, 1.0));
  uv = vec2(0.5 / 32.0) + uv * (1.0 - 1.0 / 32.0);
  return texture2D(uMultiScatterLUT, uv).rgb;
}

// Single + multiple scattering along a ray, for unit solar illuminance.
vec3 atRaymarch(vec3 pos, vec3 dir, vec3 sunDir, float tMax, int steps, out vec3 transmittance) {
  float c = dot(dir, sunDir);
  float phM = atMiePhase(c, uMieG);
  float phR = atRayleighPhase(c);
  vec3 lum = vec3(0.0);
  transmittance = vec3(1.0);
  float n = float(steps);
  for (int i = 0; i < 64; i++) {
    if (i >= steps) break;
    // quadratic distribution: more samples close to the viewer where the haze layer is
    float f0 = float(i) / n;
    float f1 = float(i + 1) / n;
    float t0 = tMax * f0 * f0;
    float t1 = tMax * f1 * f1;
    float t = mix(t0, t1, 0.4);
    float dt = t1 - t0;
    vec3 p = pos + dir * t;
    float r = length(p);
    vec3 rayS; float mieS; vec3 ext;
    atMedium(r - AT_RG, rayS, mieS, ext);
    vec3 stepT = exp(-ext * dt);
    float muS = dot(p, sunDir) / r;
    vec3 sunT = atTransmittanceToSun(r, muS);
    vec3 psi = atMultiScatter(r, muS);
    vec3 inS = rayS * (phR * sunT + psi) + mieS * (phM * sunT + psi);
    vec3 integral = (inS - inS * stepT) / max(ext, vec3(1e-9));
    lum += integral * transmittance;
    transmittance *= stepT;
  }
  return lum;
}
`;

export const TRANSMITTANCE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${ATMOSPHERE_COMMON}
void main() {
  float r, mu;
  atTransmittanceRMu(vUv, r, mu);
  vec3 pos = vec3(0.0, r, 0.0);
  vec3 dir = vec3(atSafeSqrt(1.0 - mu * mu), mu, 0.0);
  float tMax = atDistToTop(r, mu);
  vec3 od = vec3(0.0);
  const int N = 48;
  float dt = tMax / float(N);
  for (int i = 0; i < N; i++) {
    float t = (float(i) + 0.5) * dt;
    float h = length(pos + dir * t) - AT_RG;
    vec3 rayS; float mieS; vec3 ext;
    atMedium(h, rayS, mieS, ext);
    od += ext * dt;
  }
  gl_FragColor = vec4(exp(-od), 1.0);
}
`;

export const MULTISCATTER_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${ATMOSPHERE_COMMON}
uniform sampler2D uTransmittanceLUT;

vec3 tSun(float r, float mu) {
  float muHorizon = -atSafeSqrt(1.0 - (AT_RG * AT_RG) / (r * r));
  if (mu < muHorizon) return vec3(0.0);
  return texture2D(uTransmittanceLUT, atTransmittanceUv(r, mu)).rgb;
}

void main() {
  vec2 uv = clamp((vUv - vec2(0.5 / 32.0)) / (1.0 - 1.0 / 32.0), 0.0, 1.0);
  float muSun = uv.x * 2.0 - 1.0;
  float r = AT_RG + 0.001 + uv.y * (AT_RA - AT_RG - 0.002);
  vec3 pos = vec3(0.0, r, 0.0);
  // the sun lies in the y-z plane, which is the mirror plane of the half-sphere integrated below
  vec3 sunDir = vec3(0.0, muSun, atSafeSqrt(1.0 - muSun * muSun));
  vec3 lumTotal = vec3(0.0);
  vec3 fms = vec3(0.0);
  const int SQ = 8;
  const int STEPS = 20;
  float inv = 1.0 / float(SQ * SQ);
  for (int i = 0; i < SQ; i++) {
    for (int j = 0; j < SQ; j++) {
      float theta = PI * (float(i) + 0.5) / float(SQ);
      float phi = acos(clamp(1.0 - 2.0 * (float(j) + 0.5) / float(SQ), -1.0, 1.0));
      vec3 dir = vec3(sin(phi) * sin(theta), cos(phi), sin(phi) * cos(theta));
      // mirror symmetry about the sun plane lets us integrate theta over 0..pi only
      float atmoD = atRaySphere(pos, dir, AT_RA);
      float groundD = atRaySphere(pos, dir, AT_RG);
      float tMax = groundD > 0.0 ? groundD : atmoD;
      float c = dot(dir, sunDir);
      float phM = atMiePhase(c, uMieG);
      float phR = atRayleighPhase(c);
      vec3 lum = vec3(0.0);
      vec3 lumFactor = vec3(0.0);
      vec3 trans = vec3(1.0);
      float dt = tMax / float(STEPS);
      for (int s = 0; s < STEPS; s++) {
        float t = (float(s) + 0.3) * dt;
        vec3 p = pos + dir * t;
        float pr = length(p);
        vec3 rayS; float mieS; vec3 ext;
        atMedium(pr - AT_RG, rayS, mieS, ext);
        vec3 stepT = exp(-ext * dt);
        vec3 scatNoPhase = rayS + vec3(mieS);
        lumFactor += trans * (scatNoPhase - scatNoPhase * stepT) / max(ext, vec3(1e-9));
        vec3 sunT = tSun(pr, dot(p, sunDir) / pr);
        vec3 inS = (rayS * phR + vec3(mieS * phM)) * sunT;
        lum += trans * (inS - inS * stepT) / max(ext, vec3(1e-9));
        trans *= stepT;
      }
      if (groundD > 0.0) {
        vec3 hit = normalize(pos + dir * groundD) * AT_RG;
        float muG = dot(hit, sunDir) / AT_RG;
        if (muG > 0.0) lum += trans * uGroundAlbedo / PI * muG * tSun(AT_RG + 0.0005, muG);
      }
      fms += lumFactor * inv;
      lumTotal += lum * inv;
    }
  }
  gl_FragColor = vec4(lumTotal / (1.0 - fms), 1.0);
}
`;

/**
 * Sky-view LUT in absolute world azimuth. u: azimuth from north, clockwise (0..1 = 0..2 pi, wraps),
 * v: elevation relative to the true horizon with a square-root distribution that concentrates
 * texels at the horizon. It holds the summed in-scattered radiance from the Sun and the Moon,
 * already multiplied by the (pre-)exposure it was rendered with.
 */
export const SKYVIEW_PARAM = /* glsl */ `
float atSkyVToRel(float v) {
  float c = v * 2.0 - 1.0;
  return sign(c) * c * c * (PI * 0.5);
}
float atSkyRelToV(float rel) {
  return 0.5 + 0.5 * sign(rel) * sqrt(min(abs(rel) / (PI * 0.5), 1.0));
}
`;

export const SKYVIEW_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${ATMOSPHERE_COMMON}
${ATMOSPHERE_LUT_ACCESS}
${SKYVIEW_PARAM}
uniform float uCameraHeight;   // km above the ground sphere
uniform vec3 uSunDir;          // world space, y up
uniform vec3 uMoonDir;
uniform vec3 uSunE;            // pre-exposed illuminance
uniform vec3 uMoonE;
uniform vec3 uNightGlow;       // pre-exposed radiance of the moonless night sky
uniform vec2 uSkyLutSize;

void main() {
  float r = AT_RG + max(uCameraHeight, 0.0005);
  vec2 uv = vec2(vUv.x, clamp((vUv.y - 0.5 / uSkyLutSize.y) / (1.0 - 1.0 / uSkyLutSize.y), 0.0, 1.0));
  float az = uv.x * 2.0 * PI;
  float dip = acos(clamp(AT_RG / r, -1.0, 1.0));
  float elev = clamp(atSkyVToRel(uv.y) - dip, -PI * 0.5, PI * 0.5);
  float ce = cos(elev);
  vec3 dir = vec3(ce * sin(az), sin(elev), -ce * cos(az));
  vec3 pos = vec3(0.0, r, 0.0);
  float atmoD = atRaySphere(pos, dir, AT_RA);
  float groundD = atRaySphere(pos, dir, AT_RG);
  float tMax = max(groundD > 0.0 ? groundD : atmoD, 0.0);
  vec3 lum = vec3(0.0);
  vec3 trans = vec3(1.0);
  if (uSunE.x + uSunE.y + uSunE.z > 0.0) lum += atRaymarch(pos, dir, uSunDir, tMax, 40, trans) * uSunE;
  if (uMoonE.x + uMoonE.y + uMoonE.z > 0.0) lum += atRaymarch(pos, dir, uMoonDir, tMax, 24, trans) * uMoonE;
  // airglow + unresolved starlight, a little brighter towards the horizon (longer path)
  lum += uNightGlow * (1.0 + 1.5 * pow(1.0 - clamp(dir.y, 0.0, 1.0), 4.0));
  gl_FragColor = vec4(max(lum, vec3(0.0)), 1.0);
}
`;
