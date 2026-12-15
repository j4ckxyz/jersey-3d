import { LAMP_PARS } from '../town/lamp.glsl';

/**
 * Sun shadows, for every material. The world keeps two "shadow height" maps (see
 * shadow/ShadowField.ts): for each point on the map, the height below which the sun is hidden
 * by terrain, trees or buildings somewhere up-sun. A surface is in shadow when it lies under
 * that height - one texture read, however far the shadow has travelled.
 *
 *   near map   2 m cells around the viewer; height stored relative to a base to keep precision
 *   far map    32 m cells over the whole island: the hills' own shadows at a low sun
 * Both hold (height, passing): `passing` is the share of light the caster lets through (bare
 * winter trees let most of it by, a hill none). The near map also carries, in blue and alpha,
 * the height and density of the canopy straight overhead, for the light of the sky.
 *
 * Buildings and other hard-edged things have maps of their own, with no blur in them: one over
 * the same ground as the near map and a fine one (cells of 12 - 30 cm) around the viewer. Their
 * shadows are drawn into these exactly, so a wall's shadow on the street is a straight line.
 *
 * The light of the street lamps (town/lamp.glsl.ts) rides along in the same chunk and the same
 * set of uniforms: whatever takes the sun's shadows takes the lamps' light too.
 */
const SHADOW_CORE = /* glsl */ `
#ifndef SHADOW_PARS
#define SHADOW_PARS
uniform sampler2D uShadowNear;
uniform vec4 uShadowNearRect;   // xy: map origin - camera (m), z: 1 / map size (m), w: base height (m)
uniform sampler2D uShadowFar;
uniform vec4 uShadowFarRect;    // xy: map origin - camera (m), z: 1 / map size (m)
uniform vec4 uShadowSun;        // xy: horizontal unit vector towards the light, z: tan(its elevation), w: 1 while shadows are cast
uniform sampler2D uShadowNoise; // leaf-scale pattern, one repeat every 8 m
uniform vec4 uShadowCam;        // xy: where the camera is in that pattern (m), z: time (s), w: how far the pattern is squeezed along the light
uniform sampler2D uShadowSolid; // solid things: shadow height over the ground of the near map (-1000 where there is none)
uniform sampler2D uShadowFine;  // the same in fine cells around the viewer
uniform vec4 uShadowFineRect;   // xy: map origin - camera (m), z: 1 / map size (m)
uniform vec4 uShadowSolidInfo;  // x: cells across the coarse map, y: across the fine map, z: size of a fine cell (m), w: size of a coarse cell (m); 0 when unused

// One reading of a map of solid shadows. Each of the four cells around the point either holds a
// shadow or does not: where they do, their heights are blended and compared (exact along the
// line that the edge of a roof throws); where some do not, the four are blended (a soft edge one
// cell wide along the shadow of an upright corner).
float solidTap(sampler2D map, vec2 uv, float cells, float y, float lo, float hi) {
  vec2 p = uv * cells - 0.5;
  vec2 f = fract(p);
  ivec2 i = ivec2(floor(p));
  ivec2 top = ivec2(int(cells) - 1);
  vec4 s = vec4(
    texelFetch(map, clamp(i, ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(1, 0), ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(0, 1), ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(1, 1), ivec2(0), top), 0).r);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 has = step(-500.0, s);
  float cov = dot(w, has);
  if (cov < 0.002) return 1.0;
  float h = dot(w * has, s) / cov + uShadowNearRect.w;
  return 1.0 - cov * smoothstep(lo, hi, h - y);
}

// The share of sunlight that gets past buildings and other solid things. slope: rise over run
// of the surface asked about, if it is itself one of them (a roof must not shade itself).
float solidVisibility(vec3 rel, float y, float slope) {
  if (uShadowSun.w < 0.5 || uShadowSolidInfo.w <= 0.0) return 1.0;
  vec2 uvf = (rel.xz - uShadowFineRect.xy) * uShadowFineRect.z;
  vec2 ef = min(uvf, 1.0 - uvf);
  float fine = clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  float v = 1.0;
  if (fine < 1.0) {
    vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
    vec2 e = min(uv, 1.0 - uv);
    if (min(e.x, e.y) > 0.0) v = solidTap(uShadowSolid, uv, uShadowSolidInfo.x, y + 0.3 + slope * uShadowSolidInfo.w * 1.2, 0.2, 0.9);
  }
  if (fine > 0.0) v = mix(v, solidTap(uShadowFine, uvf, uShadowSolidInfo.y, y + 0.03 + slope * uShadowSolidInfo.z * 1.2, 0.05, 0.22), fine);
  return v;
}

// The same for a point on a wall that faces n: read a little way along the light, clear of
// the eaves of the wall's own roof.
float solidVisibilityWall(vec3 rel, float y, vec3 n) {
  if (uShadowSun.w < 0.5 || uShadowSolidInfo.w <= 0.0) return 1.0;
  float nh = max(dot(n.xz, uShadowSun.xy), 0.04);
  vec3 along = vec3(uShadowSun.x, 0.0, uShadowSun.y);
  vec2 uvf = (rel.xz - uShadowFineRect.xy) * uShadowFineRect.z;
  vec2 ef = min(uvf, 1.0 - uvf);
  float fine = clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  float v = 1.0;
  if (fine < 1.0) {
    float skip = min((0.4 + 1.3 * uShadowSolidInfo.w) / nh, 16.0);
    vec2 uv = (rel.xz + along.xz * skip - uShadowNearRect.xy) * uShadowNearRect.z;
    vec2 e = min(uv, 1.0 - uv);
    if (min(e.x, e.y) > 0.0) v = solidTap(uShadowSolid, uv, uShadowSolidInfo.x, y + skip * uShadowSun.z + 0.3, 0.2, 0.9);
  }
  if (fine > 0.0) {
    float skip = min((0.4 + 1.3 * uShadowSolidInfo.z) / nh, 8.0);
    vec2 uv = (rel.xz + along.xz * skip - uShadowFineRect.xy) * uShadowFineRect.z;
    v = mix(v, solidTap(uShadowFine, uv, uShadowSolidInfo.y, y + skip * uShadowSun.z + 0.03, 0.05, 0.22), fine);
  }
  return v;
}

// rel: position relative to the camera; y: its height above datum.
// Returns x: the share of direct light that arrives; y: the share the caster lets through (0 = solid).
vec2 shadowSample(vec3 rel, float y) {
  if (uShadowSun.w < 0.5) return vec2(1.0, 0.0);
  vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 16.0, 0.0, 1.0);
  vec2 r = vec2(1.0, 0.0);
  if (near < 1.0) {
    vec2 uvf = (rel.xz - uShadowFarRect.xy) * uShadowFarRect.z;
    vec2 ef = min(uvf, 1.0 - uvf);
    if (min(ef.x, ef.y) > 0.0) {
      vec2 s = texture2D(uShadowFar, uvf).rg;
      r = vec2(1.0 - (1.0 - s.g) * smoothstep(1.5, 6.0, s.r - y), s.g);
    }
  }
  if (near > 0.0) {
    vec2 s = texture2D(uShadowNear, uv).rg;
    float v = 1.0 - (1.0 - s.g) * smoothstep(0.25, 0.9, s.r + uShadowNearRect.w - y);
    r = mix(r, vec2(v, s.g), near);
  }
  return r;
}

float sunVisibility(vec3 rel, float y) {
  return shadowSample(rel, y).x * solidVisibility(rel, y, 0.0);
}

// For a roof or another sloping face of something solid (slope: its rise over its run).
float sunVisibilitySloped(vec3 rel, float y, float slope) {
  return shadowSample(rel, y).x * solidVisibility(rel, y, slope);
}

// For a wall facing n.
float sunVisibilityWall(vec3 rel, float y, vec3 n) {
  return shadowSample(rel, y).x * solidVisibilityWall(rel, y, n);
}

// The shade of foliage is not even but broken into flecks of sun, and its outline is ragged at
// the scale of the boughs.
float dappled(vec3 rel, float y) {
  vec2 s = shadowSample(rel, y);
  if (s.y < 0.02 || s.x > 0.996) return s.x;
  float k = (1.0 - smoothstep(30.0, 90.0, length(rel))) * smoothstep(0.02, 0.08, s.y) * (1.0 - smoothstep(0.35, 0.6, s.y));
  if (k <= 0.0) return s.x;
  // flecks are drawn out away from a low sun
  vec2 q = rel.xz - uShadowSun.xy * (dot(rel.xz, uShadowSun.xy) * uShadowCam.w) + uShadowCam.xy;
  q += 0.035 * sin(uShadowCam.z * vec2(1.3, 1.7) + q.yx * 2.3562);   // (a whole number of waves in one repeat)
  float n1 = texture2D(uShadowNoise, q * 0.125).r;
  float n2 = texture2D(uShadowNoise, vec2(q.y, -q.x) * 0.375 + 0.37).r;
  // the outline: read the shade again a step to one side, a different step everywhere
  vec2 s2 = shadowSample(rel + vec3(n1 - 0.5, 0.0, n2 - 0.5) * (3.0 * k), y);
  float m = min(s.x, s2.x) * 0.35 + s2.x * 0.65;
  // two sizes of gap in the leaves; the sum of two even spreads is a tent, hence the threshold
  float n = 0.5 * (n1 + n2);
  float thr = m < 0.5 ? sqrt(0.5 * m) : 1.0 - sqrt(0.5 * (1.0 - m));
  float fleck = smoothstep(-0.085, 0.085, thr - n);
  return mix(s.x, fleck, 0.72 * k);
}

// For the ground and other fixed surfaces: dappled under trees, sharp beside buildings.
float sunVisibilityDappled(vec3 rel, float y) {
  float v = solidVisibility(rel, y, 0.0);
  return v > 0.004 ? v * dappled(rel, y) : 0.0;
}

// The same, for a point inside something that is itself in the maps (a tree crown): the ray
// towards the sun is picked up skip metres on, clear of the thing's own shadow.
float sunVisibilityFrom(vec3 rel, float y, float skip) {
  return sunVisibility(rel + vec3(uShadowSun.x, 0.0, uShadowSun.y) * skip, y + skip * uShadowSun.z);
}

// How much of the sky a point on the ground sees: less under a canopy.
float skyVisibility(vec3 rel, float y) {
  vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 16.0, 0.0, 1.0);
  if (near <= 0.0) return 1.0;
  vec4 s = texture2D(uShadowNear, uv);
  return 1.0 - near * s.a * 0.42 * smoothstep(1.0, 4.0, s.b + uShadowNearRect.w - y);
}
#endif
`;

export const SHADOW_PARS = SHADOW_CORE + LAMP_PARS;
