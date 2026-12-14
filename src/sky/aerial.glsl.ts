/**
 * Aerial perspective shared by every material: distant things lose contrast and pick up the
 * colour of the sky at the horizon behind them, with per-channel extinction so far hills go
 * blue at noon and warm at sunset. Self-contained (no dependency on the LUT-generation chunks).
 */
export const AERIAL_PARS = /* glsl */ `
#ifndef AERIAL_PARS
#define AERIAL_PARS
uniform sampler2D uSkyLUT;
uniform vec2 uSkyLutSize;
uniform float uSkyScale;
uniform float uCameraHeightKm;
uniform vec3 uFogRayleigh;
uniform float uFogMie;

vec3 skyViewRadiance(vec3 dir) {
  const float RG = 6360.0;
  const float HALF_PI = 1.5707963267948966;
  float r = RG + max(uCameraHeightKm, 0.0005);
  float dip = acos(clamp(RG / r, -1.0, 1.0));
  float rel = asin(clamp(dir.y, -1.0, 1.0)) + dip;
  float v = 0.5 + 0.5 * sign(rel) * sqrt(min(abs(rel) / HALF_PI, 1.0));
  float u = atan(dir.x, -dir.z) / 6.283185307179586;
  vec2 uv = vec2(u, 0.5 / uSkyLutSize.y + v * (1.0 - 1.0 / uSkyLutSize.y));
  return texture2D(uSkyLUT, uv).rgb * uSkyScale;
}

// transmittance over a straight path through exponentially stratified air
vec3 aerialTransmittance(vec3 camPos, vec3 toPoint, float dist) {
  float h0 = max(camPos.y, 0.0);
  float xr = toPoint.y / 8000.0;
  float xm = toPoint.y / 1200.0;
  float fr = abs(xr) < 1e-3 ? 1.0 - 0.5 * xr : (1.0 - exp(-xr)) / xr;
  float fm = abs(xm) < 1e-3 ? 1.0 - 0.5 * xm : (1.0 - exp(-xm)) / xm;
  vec3 tau = uFogRayleigh * (dist * exp(-h0 / 8000.0) * fr) + vec3(uFogMie * dist * exp(-h0 / 1200.0) * fm);
  return exp(-tau);
}

vec3 applyAerial(vec3 color, vec3 worldPos, vec3 camPos) {
  vec3 v = worldPos - camPos;
  float d = length(v);
  if (d < 1.0) return color;
  vec3 dir = v / d;
  vec3 T = aerialTransmittance(camPos, v, d);
  vec3 hdir = normalize(vec3(dir.x, max(dir.y, 0.012), dir.z));
  vec3 inscatter = skyViewRadiance(hdir);
  return color * T + inscatter * (1.0 - T);
}
#endif
`;
