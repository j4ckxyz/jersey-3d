import { AERIAL_PARS } from '../sky/aerial.glsl';
import { SHADOW_PARS } from '../shadow/shadow.glsl';

/** most tree models the impostor shader has room for */
export const MAX_MODELS = 16;
/** views of every tree in the impostor atlas: compass directions x heights above the horizon */
export const IMP_AZIMUTHS = 8;
export const IMP_ELEVATIONS = 3;
/** the heights (radians above the horizon) the views are taken from */
export const IMP_ELEVATION_STEP = Math.PI / 6;

/**
 * How vegetation is lit - shared by tree meshes and impostors so that a tree does not change
 * when it swaps from one to the other. `N` is the crown-shaped normal (see treeGen.ts), `occ`
 * how deep the point sits inside the crown, `leaf` 1 on foliage and 0 on bark, `sun` what
 * reaches the tree past its neighbours and the terrain.
 */
const TREE_LIGHT = /* glsl */ `
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;

// the screen-door pattern of the cross-fades: unstructured, so that it reads as grain rather than hatching
float ditherNoise(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// what the street lamps throw on this part of the tree (/ pi)
vec3 gTreeLamp = vec3(0.0);

// N: the direction in which this part of the tree sees out of its crown; occ: how shut in it is.
vec3 shadeTree(vec3 albedo, vec3 N, vec3 V, float occ, float leaf, float sun) {
  float ndl = dot(N, uKeyDir);
  float open = 1.0 - 0.9 * occ;
  // light wraps round a mass of leaves
  float wrap = 0.35 * leaf;
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 light = uKeyColor * (diff * open * sun / PI);
  // sunlight coming through the leaves, strongest when looking towards the sun
  float toSun = clamp(dot(-V, uKeyDir), 0.0, 1.0);
  float through = leaf * sun * open * clamp(0.4 - ndl * 0.6, 0.0, 1.0) * (0.25 + 0.75 * toSun * toSun);
  light += uKeyColor * (through * 0.5 / PI) * vec3(1.0, 0.95, 0.35);
  // wood stands under the crown: it sees more of the ground and the leaves than of the sky
  float up = (N.y * 0.5 + 0.5) * mix(0.45, 1.0, leaf);
  vec3 amb = mix(uAmbientGround, uAmbientSky, up) * (0.12 + 0.88 * open);
  vec3 col = albedo * (light + amb + gTreeLamp * (0.3 + 0.7 * open));
  // leaves are glossy: they give back a little of the sky, and glint towards the sun
  vec3 H = normalize(V + uKeyDir);
  float glint = pow(clamp(dot(N, H), 0.0, 1.0), 12.0) * 0.007 * sun;
  col += (uAmbientSky * (0.022 * (0.4 + 0.6 * max(N.y, 0.0))) + uKeyColor * glint) * (leaf * open);
  return col;
}
`;

/**
 * Tree meshes (close and middle distance), drawn instanced. Each LOD covers a band of
 * distances and cross-fades with its neighbours through a screen-door pattern, the same
 * pattern on both sides so that every pixel is drawn by exactly one of them.
 *
 * With BAKE defined the same shader renders one tree, unlit, into the impostor atlas:
 * uBake 0 writes sqrt(albedo), 1 writes the normal and the depth-in-crown.
 */
export const TREE_VERT = /* glsl */ `
attribute vec4 aData;       // x: foliage, y: sway, z: sway phase, w: depth in crown
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLeafOcc;
#ifdef BAKE
varying vec3 vView;
void main() {
  vNormal = normal;
  vUv = uv;
  vLeafOcc = aData.xw;
  vec4 v = viewMatrix * vec4(position, 1.0);
  vView = v.xyz;
  gl_Position = projectionMatrix * v;
}
#else
attribute vec4 aInst0;      // xyz: foot of the tree relative to the batch origin, w: turn about the vertical
attribute vec4 aInst1;      // x: horizontal scale, y: vertical scale, z: seed 0..1, w: crown radius (m)
uniform vec3 uOriginRel;    // batch origin - camera
uniform vec4 uLod;          // fade in from x over 1/y (y = 0: no fade in), fade out from z over 1/w
uniform vec2 uWind;
uniform float uTime;
uniform float uCurvature;
uniform float uCamY;
uniform vec3 uKeyDir;
varying vec3 vRel;
varying vec2 vFade;
varying vec3 vTint;
varying float vSun;
varying vec3 vLamp;
${SHADOW_PARS}

void main() {
  vec3 foot = uOriginRel + aInst0.xyz;
  float dist = length(foot);
  float fadeOut = clamp((dist - uLod.z) * uLod.w, 0.0, 1.0);
  float fadeIn = uLod.y > 0.0 ? clamp((dist - uLod.x) * uLod.y, 0.0, 1.0) : 1.0;
  if (fadeOut >= 1.0 || fadeIn <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vFade = vec2(fadeOut, fadeIn);

  float c = cos(aInst0.w);
  float s = sin(aInst0.w);
  vec3 p = position * vec3(aInst1.x, aInst1.y, aInst1.x);
  p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  vec3 n = normal / vec3(aInst1.x, aInst1.y, aInst1.x);
  n = normalize(vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z));

  // wind: limbs sway with the gusts, leaves tremble
  float sway = aData.y;
  float phase = aData.z * 6.2832 + aInst1.z * 40.0;
  float gust = 0.5 + 0.5 * sin(uTime * 0.6 + aInst1.z * 30.0 + dot(aInst0.xz, vec2(0.031, 0.017)));
  p.xz += uWind * (sway * sway * (0.010 + 0.022 * gust) * (1.0 + 0.6 * sin(uTime * 1.7 + phase)));
  p += n * (aData.x * 0.004 * length(uWind) * sin(uTime * 5.1 + phase * 3.0 + p.y * 2.3));

  vec3 rel = foot + p;
  vRel = rel;
  vNormal = n;
  vUv = uv;
  vLeafOcc = aData.xw;
  // every tree a little different in colour
  float h1 = fract(aInst1.z * 7.31);
  float h2 = fract(aInst1.z * 13.77);
  vTint = vec3(0.90 + 0.22 * h1, 0.92 + 0.14 * h2, 0.82 + 0.3 * h1) * (0.88 + 0.24 * h2);
  // and every bough of it: some a little yellower, some darker
  float h3 = fract(aData.z * 5.37 + aInst1.z * 3.1);
  vTint *= mix(vec3(1.0), vec3(0.86 + 0.3 * h3, 0.9 + 0.2 * h3, 0.8 + 0.25 * fract(h3 * 7.7)), aData.x);
  // sunlight reaching this part past everything but the tree's own crown
  vSun = sunVisibilityFrom(rel, rel.y + uCamY, aInst1.w * 1.15 + 0.5);
  // street lamps light a tree from the side and below, as far up as their lanterns
  vLamp = lampLight(rel) * (0.159155 * (1.0 - smoothstep(4.0, 11.0, p.y)));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
#endif
`;

export const TREE_FRAG = /* glsl */ `
uniform sampler2DArray uFoliage;
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform float uLeafLayer;
uniform float uBarkLayer;
uniform vec3 uBarkTint;
uniform vec3 uLeafTint;
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLeafOcc;
#ifdef BAKE
uniform float uBake;
varying vec3 vView;
#else
uniform float uCamY;
varying vec3 vRel;
varying vec2 vFade;
varying vec3 vTint;
varying float vSun;
varying vec3 vLamp;
${TREE_LIGHT}
${AERIAL_PARS}
#endif

void main() {
#ifndef BAKE
  float dth = ditherNoise(gl_FragCoord.xy);
  if (dth < vFade.x || dth >= vFade.y) discard;
  vec3 pos = vRel;
  vec3 toEye = -normalize(vRel);
#else
  vec3 pos = vView;
  vec3 toEye = vec3(0.0, 0.0, 1.0);
#endif
  float leaf = step(0.5, vLeafOcc.x);
  vec3 albedo;
  vec3 N = normalize(vNormal);
  if (leaf > 0.5) {
    vec4 t = texture(uFoliage, vec3(vUv, uLeafLayer));
    if (t.a < 0.5) discard;
    // a spray seen edge on is a streak, not foliage: leave it out (the pattern is fixed to the leaves)
    vec3 face = normalize(cross(dFdx(pos), dFdy(pos)));
    vec2 cell = floor(vUv * 192.0);
    float grain = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    if (abs(dot(face, toEye)) < 0.07 + 0.13 * grain) discard;
    albedo = t.rgb * uLeafTint;
  } else {
    vec4 t = texture(uMatA, vec3(vUv, uBarkLayer));
    albedo = t.rgb * uBarkTint * mix(0.7, 1.15, t.a);
#ifndef BAKE
    if (!gl_FrontFacing) N = -N;
    // the relief of the bark, in a frame built from how the texture lies on screen
    vec2 nt = texture(uMatN, vec3(vUv, uBarkLayer)).rg * 2.0 - 1.0;
    vec3 dp1 = dFdx(vRel);
    vec3 dp2 = dFdy(vRel);
    vec2 du1 = dFdx(vUv);
    vec2 du2 = dFdy(vUv);
    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * du1.x + dp1perp * du2.x;
    vec3 B = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    N = normalize(N * sqrt(max(0.0, 1.0 - dot(nt, nt))) + (T * nt.x + B * nt.y) * (inv * 0.9));
#endif
  }
#ifdef BAKE
  if (uBake < 0.5) gl_FragColor = vec4(sqrt(albedo), 1.0);
  // alpha: 1 .. 0.5 on foliage from the outside of the crown inwards, below 0.5 on bark
  else gl_FragColor = vec4(N * 0.5 + 0.5, leaf > 0.5 ? 1.0 - 0.5 * vLeafOcc.y : 0.49 * (1.0 - vLeafOcc.y));
#else
  if (leaf > 0.5) albedo *= vTint;
  gTreeLamp = vLamp;
  vec3 col = shadeTree(albedo, N, toEye, vLeafOcc.y, leaf, vSun);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
#endif
}
`;

/** Averages the oversized bake down into an atlas frame, weighting by coverage. */
export const BAKE_DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tCover;
uniform vec2 uTexel;
uniform vec4 uFill;
uniform float uBake;
uniform int uTaps;
varying vec2 vUv;
void main() {
  vec4 sum = vec4(0.0);
  float wsum = 0.0;
  float half_ = float(uTaps - 1) * 0.5;
  for (int j = 0; j < uTaps; j++) {
    for (int i = 0; i < uTaps; i++) {
      vec2 uv = vUv + (vec2(float(i), float(j)) - half_) * uTexel;
      float w = texture2D(tCover, uv).a;
      sum += texture2D(tSrc, uv) * w;
      wsum += w;
    }
  }
  float n = float(uTaps * uTaps);
  if (uBake < 0.5) gl_FragColor = vec4(wsum > 0.0 ? sum.rgb / wsum : uFill.rgb, wsum / n);
  else gl_FragColor = wsum > 0.0 ? sum / wsum : uFill;
}
`;

/**
 * Impostors: beyond the reach of the meshes a tree is one quad showing a picture of it taken
 * from the nearest of 24 directions, with a normal for every pixel so it is still lit by the
 * sun of the moment. The quad lies in the plane the picture was taken in.
 */
export const IMPOSTOR_VERT = /* glsl */ `
#define NMODEL ${MAX_MODELS}
attribute vec4 aInst0;      // xyz: foot of the tree relative to the tile origin (y above datum), w: turn
attribute vec4 aInst1;      // x: horizontal scale, y: vertical scale, z: seed, w: model
uniform vec3 uOriginRel;    // tile origin - camera (y: -camera height)
uniform vec4 uLod;          // fade in from x over 1/y, fade out from z over 1/w
uniform vec4 uFrame[NMODEL];  // x: half width of the pictures (m), y z w: half height at each elevation
uniform vec4 uFrameB[NMODEL]; // x: height of the picture centre (m), y: crown radius (m)
uniform float uCurvature;
uniform float uCamY;
varying vec3 vRel;
varying vec3 vUvl;          // atlas uv, layer
varying vec2 vFade;
varying vec3 vTint;
varying vec2 vTurn;         // cos, sin of the tree's turn
varying float vSun;
varying vec3 vLamp;
${SHADOW_PARS}

void main() {
  vec3 foot = uOriginRel + aInst0.xyz;
  float dist = length(foot);
  float fadeIn = clamp((dist - uLod.x) * uLod.y, 0.0, 1.0);
  float fadeOut = clamp((dist - uLod.z) * uLod.w, 0.0, 1.0);
  if (fadeIn <= 0.0 || fadeOut >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vFade = vec2(fadeOut, fadeIn);
  int m = int(aInst1.w + 0.5);
  vec4 fr = uFrame[m];
  vec4 fb = uFrameB[m];
  vec3 centre = foot + vec3(0.0, fb.x * aInst1.y, 0.0);
  vec3 toCam = -normalize(centre);
  // nearest picture: its compass direction (in the tree's own frame) and height
  float az = atan(toCam.x, toCam.z) - aInst0.w;
  float ai = floor(az / 6.2831853 * ${IMP_AZIMUTHS}.0 + 0.5 + (fract(aInst1.z * 91.7) - 0.5) * 0.3);
  float el = asin(clamp(toCam.y, -1.0, 1.0));
  float ei = clamp(floor(el / ${IMP_ELEVATION_STEP.toFixed(6)} + 0.5), 0.0, ${IMP_ELEVATIONS - 1}.0);
  float A = ai * (6.2831853 / ${IMP_AZIMUTHS}.0) + aInst0.w;
  float E = ei * ${IMP_ELEVATION_STEP.toFixed(6)};
  vec3 d = vec3(sin(A) * cos(E), sin(E), cos(A) * cos(E));
  vec3 right = vec3(cos(A), 0.0, -sin(A));
  vec3 up = cross(d, right);
  float halfH = ei < 0.5 ? fr.y : (ei < 1.5 ? fr.z : fr.w);
  vec3 offs = right * (position.x * fr.x * aInst1.x) + up * vec3(aInst1.x, aInst1.y, aInst1.x) * (position.y * halfH);
  vec3 rel = centre + offs;
  vRel = rel;
  float col = mod(ai, ${IMP_AZIMUTHS}.0);
  // stay a texel inside the picture: its neighbours in the atlas are other views
  vUvl = vec3((col + 0.5 + position.x * 0.492) / ${IMP_AZIMUTHS}.0, (ei + 0.5 + position.y * 0.492) / ${IMP_ELEVATIONS}.0, aInst1.w);
  vTurn = vec2(cos(aInst0.w), sin(aInst0.w));
  float h1 = fract(aInst1.z * 7.31);
  float h2 = fract(aInst1.z * 13.77);
  vTint = vec3(0.90 + 0.22 * h1, 0.92 + 0.14 * h2, 0.82 + 0.3 * h1) * (0.88 + 0.24 * h2);
  vSun = sunVisibilityFrom(rel, rel.y + uCamY, fb.y * aInst1.x * 1.15 + 0.5);
  vLamp = lampLight(rel) * (0.159155 * (1.0 - smoothstep(4.0, 11.0, rel.y - foot.y)));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`;

export const IMPOSTOR_FRAG = /* glsl */ `
uniform sampler2DArray uImpA;   // sqrt(albedo), coverage
uniform sampler2DArray uImpN;   // normal, depth in crown (and foliage or bark)
uniform vec2 uImpSize;          // atlas size in pixels
uniform float uCamY;
varying vec3 vRel;
varying vec3 vUvl;
varying vec2 vFade;
varying vec3 vTint;
varying vec2 vTurn;
varying float vSun;
varying vec3 vLamp;
${TREE_LIGHT}
${AERIAL_PARS}

void main() {
  float dth = ditherNoise(gl_FragCoord.xy);
  if (dth < vFade.x || dth >= vFade.y) discard;
  vec4 a = texture(uImpA, vUvl);
  // thin parts fade from the small mip levels: make up for it, or far trees lose their crowns
  vec2 px = vUvl.xy * uImpSize;
  vec2 dx = dFdx(px);
  vec2 dy = dFdy(px);
  float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  if (a.a * (1.0 + 0.35 * lod) < 0.5) discard;
  vec4 nb = texture(uImpN, vUvl);
  vec3 n = nb.xyz * 2.0 - 1.0;
  vec3 N = normalize(vec3(vTurn.x * n.x + vTurn.y * n.z, n.y, -vTurn.y * n.x + vTurn.x * n.z));
  // alpha of the normal atlas: 1 .. 0.5 foliage from the outside inwards, 0.5 .. 0 bark
  float leaf = step(0.5, nb.a);
  float occ = leaf > 0.5 ? (1.0 - nb.a) * 2.0 : 1.0 - nb.a * 2.0;
  vec3 albedo = a.rgb * a.rgb * mix(vec3(1.0), vTint, leaf);
  vec3 V = -normalize(vRel);
  gTreeLamp = vLamp;
  vec3 col = shadeTree(albedo, N, V, clamp(occ, 0.0, 1.0), leaf, vSun);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;
