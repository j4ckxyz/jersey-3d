import * as THREE from 'three';
import { AERIAL_PARS } from '../sky/aerial.glsl';

/**
 * Street lamps (town/StreetLights.ts) light the world through two maps drawn from above: for
 * each spot, the light the lamps around it throw on level ground, in lux. A fine one follows
 * the viewer; a coarse one reaches the streets several kilometres off. Any material can then
 * be lit by every lamp on the island with one or two texture reads - which is what lets a
 * small GPU show a whole town at night. The two maps share one texture, side by side: the
 * ground's material is at the limit of 16 textures that every WebGL 2 device allows.
 *
 * (Lamp light is not shadowed: it passes through walls into back gardens. It is the price of
 * lighting thousands of lamps at once.)
 */
export const LAMP_UNIFORMS = {
  /** the fine map on the left, the coarse one beside it */
  uLampMap: { value: null as THREE.Texture | null },
  /** xy: map origin - camera (m), z: 1 / map size (m), w: gain - exposure per lux while the lamps are lit, 0 when they are off */
  uLampNearRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** the same for the coarse map; w: gain of the light that shop windows spill (alpha of the map) */
  uLampFarRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** where the maps lie in the texture: x: width of the fine one, y: width of the coarse one, z: its height (shares of the texture) */
  uLampAtlas: { value: new THREE.Vector4(0.5, 0.5, 1, 0) },
};

export const LAMP_PARS = /* glsl */ `
#ifndef LAMP_PARS
#define LAMP_PARS
uniform sampler2D uLampMap;     // light of the street lamps on level ground (lux): fine cells around the viewer, and beside them coarse cells further out
uniform vec4 uLampNearRect;     // xy: fine map origin - camera (m), z: 1 / map size (m), w: gain (0 while the lamps are off)
uniform vec4 uLampFarRect;      // the same for the coarse map; w: gain of what shop windows spill (alpha of the map)
uniform vec4 uLampAtlas;        // x: width of the fine map, y: width of the coarse one, z: its height (shares of the texture)

// What the lamp map holds at a point (rel: relative to the camera): rgb the street lamps (lux), a the shop windows.
vec4 lampMap(vec3 rel) {
  vec2 uv = (rel.xz - uLampNearRect.xy) * uLampNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 12.0, 0.0, 1.0);
  vec4 l = vec4(0.0);
  if (near < 1.0) {
    vec2 uvf = (rel.xz - uLampFarRect.xy) * uLampFarRect.z;
    vec2 ef = min(uvf, 1.0 - uvf);
    uvf = clamp(uvf, 0.004, 0.996);
    l = texture2D(uLampMap, vec2(uLampAtlas.x + uvf.x * uLampAtlas.y, uvf.y * uLampAtlas.z)) * clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  }
  if (near > 0.0) {
    uv = clamp(uv, 0.002, 0.998);
    l = mix(l, texture2D(uLampMap, vec2(uv.x * uLampAtlas.x, uv.y)), near);
  }
  return l;
}

// Pre-exposed illuminance on level ground from the street lamps and from the shop windows.
vec3 lampLight(vec3 rel) {
  if (uLampNearRect.w <= 0.0) return vec3(0.0);
  vec4 l = lampMap(rel);
  return l.rgb * uLampNearRect.w + vec3(1.0, 0.9, 0.76) * (l.a * uLampFarRect.w);
}

// The same on an upright face at height h above the pavement, read a step out from it (out2:
// the way it faces, level). Lanterns throw nothing upwards and a shop window lights what is
// level with it, so the light dies away up the wall; a little comes back off the street.
vec3 lampLightWall(vec3 rel, vec2 out2, float h) {
  if (uLampNearRect.w <= 0.0) return vec3(0.0);
  vec4 l = lampMap(rel + vec3(out2.x, 0.0, out2.y) * 1.6);
  return l.rgb * (uLampNearRect.w * (0.05 + 0.5 * (1.0 - smoothstep(2.5, 7.5, h))))
       + vec3(1.0, 0.9, 0.76) * (l.a * uLampFarRect.w * (0.03 + 0.3 * (1.0 - smoothstep(1.0, 4.5, h))));
}

#endif
`;

/** room for lamp types in the shaders */
export const MAX_LAMP_TYPES = 8;

/** One lamp's pool of light, drawn from above into a lamp map: a quad per lamp, added up. */
export const LAMP_SPLAT_VERT = /* glsl */ `
attribute vec4 aLamp;           // x, z (world m), heading (rad, the way the arm points, clockwise from +z), type
attribute vec2 aLampB;          // the ground at its foot (m above datum); how far out its lantern stands (m)
uniform vec3 uField;            // centre of the map x, z (m); 1 / its half size
uniform float uCell;            // size of its cells (m)
uniform vec4 uTypeA[${MAX_LAMP_TYPES}];   // lantern height (m); spread along and across the road (in heights); throw towards the road (heights)
uniform vec4 uTypeB[${MAX_LAMP_TYPES}];   // rgb: colour x luminous flux / (2 pi height^2)  (lux); w: 1 for the light of a shop window (kept apart, in alpha)
varying vec2 vQ;
varying vec2 vP;
varying vec4 vE;
varying vec2 vUvField;          // this spot in the map
varying vec4 vLantern;          // the lantern in the map (xy), the ground under it and its height above that (m)
void main() {
  int t = int(aLamp.w + 0.5);
  vec4 A = uTypeA[t];
  float h = A.x;
  // in a coarse map the pool is spread over a cell or so; the light in it stays the same
  float blur = 0.8 * uCell / h;
  float a = sqrt(A.y * A.y + blur * blur);
  float b = sqrt(A.z * A.z + blur * blur);
  float reach = 2.8 * h * a + uCell;
  vec2 local = position.xy * reach;             // x: along the road, y: towards it
  vQ = vec2(local.x / (a * h), (local.y - A.w * h) / (b * h));
  vP = position.xy;
  vec4 B = uTypeB[t];
  vE = B.w > 0.5 ? vec4(0.0, 0.0, 0.0, B.r / (a * b)) : vec4(B.rgb / (a * b), 0.0);
  float s = sin(aLamp.z);
  float c = cos(aLamp.z);
  vec2 w = aLamp.xy + vec2(c, -s) * local.x + vec2(s, c) * local.y;
  gl_Position = vec4((w - uField.xy) * uField.z, 0.0, 1.0);
  vUvField = gl_Position.xy * 0.5 + 0.5;
  vLantern = vec4((aLamp.xy + vec2(s, c) * aLampB.y - uField.xy) * uField.z * 0.5 + 0.5, aLampB.x, h);
}
`;

export const LAMP_SPLAT_FRAG = /* glsl */ `
uniform sampler2D uRoofs;       // the tops of the buildings over the same ground (m above datum; -1000: none)
uniform float uRoofsOn;
uniform float uSpan;            // the map's size on the ground (m)
varying vec2 vQ;
varying vec2 vP;
varying vec4 vE;
varying vec2 vUvField;
varying vec4 vLantern;
void main() {
  // a small lantern over a plane lights it as cos^3 of the angle from straight down
  float f = pow(1.0 + dot(vQ, vQ), -1.5);
  float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(vP.x), abs(vP.y)));
  float lit = 1.0;
  if (uRoofsOn > 0.5) {
    // a building between this spot and the lantern hides it: the way there is walked in a few
    // strides, looking each time whether a roof stands higher than the line of sight
    vec2 d = vLantern.xy - vUvField;
    float far = length(d) * uSpan;   // metres to the lantern
    const int N = 8;
    for (int i = 0; i < N; i++) {
      float k = (float(i) + 0.5) / float(N);
      // (not within a stride of the wall the lantern may hang on, nor of the one this spot may lie against)
      if (k * far < 1.6 || (1.0 - k) * far < 1.2) continue;
      float roof = texture2D(uRoofs, vUvField + d * k).r;
      float sight = vLantern.z + 0.2 + k * (vLantern.w - 0.2);
      lit = min(lit, 1.0 - smoothstep(0.3, 1.5, roof - sight));
    }
  }
  gl_FragColor = vE * (f * edge * lit);
}
`;

/** Lamp columns, brackets and lanterns near the viewer: instanced, one mesh per type. */
export const LAMP_POST_VERT = /* glsl */ `
attribute float aPart;          // 0 column, 1 lantern body, 2 the part that glows
attribute vec4 aInst;           // x, y, z of the foot (m; x and z from the origin of the set), heading
uniform vec3 uOriginRel;
uniform float uCurvature;
varying vec3 vRel;
varying vec3 vNormal;
varying float vPart;
varying float vHeight;
varying float vUp;
void main() {
  float s = sin(aInst.w);
  float c = cos(aInst.w);
  vec3 p = vec3(position.x * c + position.z * s, position.y, -position.x * s + position.z * c);
  vNormal = vec3(normal.x * c + normal.z * s, normal.y, -normal.x * s + normal.z * c);
  vec3 rel = uOriginRel + aInst.xyz + p;
  vHeight = aInst.y + position.y;
  vUp = position.y;
  vPart = aPart;
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`;

export const lampPostFrag = (shadowPars: string): string => /* glsl */ `
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uCamY;
uniform vec3 uSteel;            // the colour of the column
uniform vec4 uGlow;             // rgb: pre-exposed radiance of the lit lantern, w: 1 while the lamps are lit
uniform vec2 uRange;
varying vec3 vRel;
varying vec3 vNormal;
varying float vPart;
varying float vHeight;
varying float vUp;
${AERIAL_PARS}
${shadowPars}
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float dist = length(vRel);
  float fade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  if (fade < 1.0 && hash2(gl_FragCoord.xy) >= fade) discard;
  vec3 N = normalize(vNormal);
  vec3 V = -vRel / dist;
  float sun = sunVisibility(vRel, vHeight);
  vec3 albedo = vPart < 0.5 ? uSteel : vPart < 1.5 ? vec3(0.045, 0.047, 0.05) : vec3(0.55, 0.56, 0.54);
  float ndl = max(dot(N, uKeyDir), 0.0);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  // its own lantern lights the top of the column; its neighbours the rest
  vec3 lamp = lampLight(vRel) * (0.3 / PI);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb + lamp);
  // dull metal
  vec3 H = normalize(V + uKeyDir);
  col += uKeyColor * (pow(max(dot(N, H), 0.0), 24.0) * 0.06 * ndl * sun) * (vPart < 0.5 ? 1.0 : 0.4);
  if (vPart > 1.5) col = mix(col, uGlow.rgb, uGlow.w);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Every lamp on the island as a point of light, for the ones too far off to be drawn as
 * lanterns: across the bay a lit road is a string of them. A point is given the brightness
 * that sends the eye the same light as the lantern would - so it neither swells nor vanishes
 * with distance - and never less than a pixel and a half across, so that it does not flicker.
 */
export const LAMP_POINT_VERT = /* glsl */ `
attribute float aType;          // (position: the lantern, world m)
uniform vec3 uOriginRel;
uniform float uCurvature;
uniform float uCamY;
uniform float uPixel;           // pixels per radian
uniform float uGain;            // exposure per cd/m2 while the lamps are lit, else 0
uniform vec4 uTypeC[${MAX_LAMP_TYPES}];   // rgb: colour, w: luminous intensity towards the horizon (cd)
varying vec3 vColour;
${AERIAL_PARS}
void main() {
  vec3 rel = uOriginRel + position;
  float d = length(rel);
  if (uGain <= 0.0 || d < 45.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    return;
  }
  vec4 C = uTypeC[int(aType + 0.5)];
  // seen from below a lantern is far brighter than from level with it; from above only its spill shows
  float mu = rel.y / d;
  float I = C.w * mix(0.12, 1.0, smoothstep(-0.03, 0.02, mu)) * (1.0 + 16.0 * max(mu, 0.0));
  float size = clamp(uPixel * 0.55 / d, 1.6, 9.0);
  float omega = 0.785 * (size / uPixel) * (size / uPixel);
  vec3 T = aerialTransmittance(vec3(0.0, uCamY, 0.0), rel, d);
  vColour = C.rgb * T * (I / (d * d * omega) * uGain * smoothstep(45.0, 110.0, d));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
  gl_PointSize = size;
}
`;

export const LAMP_POINT_FRAG = /* glsl */ `
varying vec3 vColour;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  // a soft disc: twice the mean at its centre, nothing at its rim
  float a = (1.0 - r2) * 2.0;
  gl_FragColor = vec4(min(vColour * a, vec3(48.0)), 1.0);
}
`;
