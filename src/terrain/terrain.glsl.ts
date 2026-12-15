import { AERIAL_PARS } from '../sky/aerial.glsl';
import { SHADOW_PARS } from '../shadow/shadow.glsl';

/**
 * Terrain vertex shader (CDLOD). One shared grid mesh is stamped over each quadtree node; every
 * vertex reads its height straight from the node's height tile and, towards the far edge of its
 * detail range, slides onto the vertex (and the smoother height) of the next coarser level so
 * that levels meet without cracks or popping. Positions are built relative to the camera to keep full float precision
 * 15 km from the origin.
 */
export const TERRAIN_VERT = /* glsl */ `
uniform highp usampler2D uHeightTex;
uniform highp usampler2D uHeightTexB; // the next coarser level's tile (morph target)
uniform vec2 uNodeRel;   // node origin - camera, xz (m)
uniform float uSpacing;  // metres per grid unit
uniform vec4 uTex;       // xy: height texel of the node origin, z: texels per grid unit, w: skirt depth (m)
uniform vec4 uTexB;      // the same mapping into the coarser tile
uniform vec4 uLod;       // x: morph start distance, y: 1 / morph length
uniform vec3 uCam;       // x: (camera height above ground)^2, y: camera height above datum
uniform vec2 uHScale;    // metres = texel * x + y
uniform float uCurvature;

varying vec3 vRel;       // position relative to the camera, world axes
varying float vHeight;   // true height above datum (before the curvature drop)

float fetchH(vec2 g) {
  ivec2 t = ivec2(uTex.xy + g * uTex.z + 0.5);
  return float(texelFetch(uHeightTex, t, 0).r) * uHScale.x + uHScale.y;
}

float fetchCoarse(vec2 g) {
  ivec2 t = ivec2(uTexB.xy + g * uTexB.z + 0.5);
  return float(texelFetch(uHeightTexB, t, 0).r) * uHScale.x + uHScale.y;
}

void main() {
  vec2 g = position.xy;
  vec2 rel = uNodeRel + g * uSpacing;
  float k = clamp((sqrt(dot(rel, rel) + uCam.x) - uLod.x) * uLod.y, 0.0, 1.0);
  float h = fetchH(g);
  if (k > 0.0) {
    vec2 g1 = floor(g * 0.5) * 2.0;
    h = mix(h, fetchCoarse(g1), k);
    rel = uNodeRel + mix(g, g1, k) * uSpacing;
  }
  vHeight = h;
  h -= position.z * uTex.w + dot(rel, rel) * uCurvature;
  vRel = vec3(rel.x, h - uCam.y, rel.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vRel, 1.0);
}
`;

/** Shared by every terrain fragment shader variant: surface normal from the slope tiles. */
export const TERRAIN_NORMAL = /* glsl */ `
uniform sampler2D uSlopeA;  // slopes of the tile the geometry uses
uniform sampler2D uSlopeB;  // slopes of the next coarser tile (blended in over the morph range)
uniform vec4 uNrmA;         // xy: tile origin - camera (m), z: texels per metre
uniform vec4 uNrmB;
uniform vec4 uLod;
uniform vec3 uCam;
varying vec3 vRel;
varying float vHeight;

vec3 terrainNormal() {
  float d = sqrt(dot(vRel.xz, vRel.xz) + uCam.x);
  float k = clamp((d - uLod.x) * uLod.y, 0.0, 1.0);
  vec2 sa = texture2D(uSlopeA, ((vRel.xz - uNrmA.xy) * uNrmA.z + 0.5) / 257.0).rg;
  vec2 sb = texture2D(uSlopeB, ((vRel.xz - uNrmB.xy) * uNrmB.z + 0.5) / 257.0).rg;
  vec2 s = mix(sa, sb, k);
  return normalize(vec3(-s.x, 1.0, -s.y));
}
`;

/** Fallback when no surface data is deployed: plain colours by height and slope. */
export const TERRAIN_FRAG_PLAIN = /* glsl */ `
${TERRAIN_NORMAL}
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
${AERIAL_PARS}

void main() {
  vec3 N = terrainNormal();
  vec3 land = mix(vec3(0.06, 0.09, 0.03), vec3(0.25, 0.21, 0.18), smoothstep(0.16, 0.36, 1.0 - N.y));
  vec3 albedo = mix(vec3(0.42, 0.36, 0.26), land, smoothstep(4.9, 5.7, vHeight));
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  vec3 col = albedo * (uKeyColor * (max(dot(N, uKeyDir), 0.0) * 0.3183099) + amb);
  col = applyAerial(col, vRel + vec3(0.0, uCam.y, 0.0), vec3(0.0, uCam.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

/** number of land-cover classes the shader has room for */
export const MAX_CLASSES = 32;

/**
 * Terrain fragment shader. What the ground is made of comes from three sources:
 *   - the land-cover class of every 2 m cell (grass, crop, sand, rock, road ...), which picks a
 *     scanned material; neighbouring classes are blended along a height-map-shaped edge;
 *   - the satellite ground-colour map, which sets the actual colour of every field and beach
 *     (the material supplies the detail, normalised by its mean colour); far away it is used
 *     on its own;
 *   - the tide: ground below the last high-water mark is dark and wet, and close to the water
 *     it carries a film that mirrors the sky.
 */
export const TERRAIN_FRAG = /* glsl */ `
${TERRAIN_NORMAL}
#define NCLASS ${MAX_CLASSES}
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uSeaLevel;
uniform sampler2D uNoise;
uniform highp usampler2D uClassTex;
uniform vec4 uCls;         // xy: class tile origin - camera (m), z: texels per metre, w: last texel index (-1: no class data here)
uniform sampler2D uTintMap;
uniform vec4 uTintRect;    // xy: map origin - camera (m), zw: 1 / map size (m)
uniform sampler2DArray uMatA;   // albedo, height in alpha
uniform sampler2DArray uMatN;   // normal xy
uniform vec4 uClassA[NCLASS];   // x: material layer, y: 1 / repeat (m), z: share of colour taken from the satellite map, w: response to wetting
uniform vec4 uClassB[NCLASS];   // rgb: 1 / mean albedo of the material, a: roughness
uniform vec4 uClassC[NCLASS];   // rgb: multiplier on the material's own colour, a: 1 for open water
uniform vec2 uUvOff;       // camera xz modulo 640 m (keeps texture coordinates small and exact)
uniform vec4 uFade;        // x: start of the blend to the large repeat (m), y: 1 / its length, z: start of the fade to plain satellite colour, w: 1 / its length
uniform vec4 uWet;         // x: level of the last high water (m)
${AERIAL_PARS}
${SHADOW_PARS}

const float PI = 3.14159265358979;

// One material at a world position: colour, height and the tilt of its normal in world xz.
// Near the viewer it repeats at its true size; further out the same scan is laid eight times
// larger and turned by atan(4/3), which hides the repeat (both periods divide 640 m).
void readMaterial(vec4 ca, vec2 p, vec2 dpx, vec2 dpy, float farK, out vec4 col, out vec2 tilt) {
  col = vec4(0.0);
  tilt = vec2(0.0);
  vec4 c1 = vec4(0.0);
  vec2 t1 = vec2(0.0);
  if (farK < 1.0) {
    vec3 uv = vec3(p * ca.y, ca.x);
    c1 = textureGrad(uMatA, uv, dpx * ca.y, dpy * ca.y);
    vec2 n = textureGrad(uMatN, uv, dpx * ca.y, dpy * ca.y).rg * 2.0 - 1.0;
    t1 = vec2(n.x, -n.y);
  }
  vec4 c2 = c1;
  vec2 t2 = t1;
  if (farK > 0.0) {
    float s = ca.y * 0.125;
    const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec2 gx = (R * dpx) * s;
    vec2 gy = (R * dpy) * s;
    vec3 uv = vec3((R * p) * s, ca.x);
    c2 = textureGrad(uMatA, uv, gx, gy);
    vec2 n = textureGrad(uMatN, uv, gx, gy).rg * 2.0 - 1.0;
    t2 = vec2(0.6 * n.x - 0.8 * n.y, -0.8 * n.x - 0.6 * n.y);
  }
  col = mix(c1, c2, farK);
  tilt = mix(t1, t2, farK);
}

void main() {
  vec3 Ng = terrainNormal();
  vec2 rel = vRel.xz;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec2 p = rel + uUvOff;
  vec2 dpx = dFdx(rel);
  vec2 dpy = dFdy(rel);
  vec4 nz = texture2D(uNoise, p / 20.0);
  vec4 nzFine = texture2D(uNoise, p / 5.0);

  // satellite ground colour
  vec2 tuv = (rel - uTintRect.xy) * uTintRect.zw;
  vec3 tint = texture2D(uTintMap, tuv).rgb;
  float inMap = step(0.0, min(min(tuv.x, tuv.y), min(1.0 - tuv.x, 1.0 - tuv.y)));
  tint = mix(vec3(0.30, 0.27, 0.21), tint, inMap);

  float h = vHeight;
  vec3 albedo = tint;
  vec2 tilt = vec2(0.0);
  float rough = 0.9;
  float shoreK = 1.0 - smoothstep(4.4, 5.4, h);
  float wetResp = 0.75 * shoreK;
  float water = 0.0;

  float detail = 1.0 - clamp((dist - uFade.z) * uFade.w, 0.0, 1.0);
  if (uCls.w >= 0.0 && detail > 0.0) {
    // class of the four cells around the point (the lookup wobbles a little so edges are not ruler-straight)
    vec2 ct = clamp((rel + (nz.rg - 0.5) * 3.0 - uCls.xy) * uCls.z, vec2(0.0), vec2(uCls.w));
    ivec2 i0 = ivec2(ct);
    vec2 f = ct - vec2(i0);
    ivec2 i1 = min(i0 + 1, ivec2(int(uCls.w)));
    ivec4 c = ivec4(
      int(texelFetch(uClassTex, i0, 0).r),
      int(texelFetch(uClassTex, ivec2(i1.x, i0.y), 0).r),
      int(texelFetch(uClassTex, ivec2(i0.x, i1.y), 0).r),
      int(texelFetch(uClassTex, i1, 0).r));
    vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    int cA = c.x;
    int cB = c.x;
    float wA = 1.0;
    float wB = 0.0;
    if (c.y != c.x || c.z != c.x || c.w != c.x) {
      // total weight of each cell's class, then the two heaviest classes
      vec4 W = w;
      W.x += (c.y == c.x ? w.y : 0.0) + (c.z == c.x ? w.z : 0.0) + (c.w == c.x ? w.w : 0.0);
      W.y += (c.x == c.y ? w.x : 0.0) + (c.z == c.y ? w.z : 0.0) + (c.w == c.y ? w.w : 0.0);
      W.z += (c.x == c.z ? w.x : 0.0) + (c.y == c.z ? w.y : 0.0) + (c.w == c.z ? w.w : 0.0);
      W.w += (c.x == c.w ? w.x : 0.0) + (c.y == c.w ? w.y : 0.0) + (c.z == c.w ? w.z : 0.0);
      wA = W.x;
      if (W.y > wA) { cA = c.y; wA = W.y; }
      if (W.z > wA) { cA = c.z; wA = W.z; }
      if (W.w > wA) { cA = c.w; wA = W.w; }
      cB = cA;
      if (c.x != cA && W.x > wB) { cB = c.x; wB = W.x; }
      if (c.y != cA && W.y > wB) { cB = c.y; wB = W.y; }
      if (c.z != cA && W.z > wB) { cB = c.z; wB = W.z; }
      if (c.w != cA && W.w > wB) { cB = c.w; wB = W.w; }
    }
    cA = min(cA, NCLASS - 1);
    cB = min(cB, NCLASS - 1);

    float farK = clamp((dist - uFade.x) * uFade.y, 0.0, 1.0);
    float sat = 1.0 - detail;   // with distance every class hands over to the satellite colour
    vec4 A = uClassA[cA];
    vec4 mc;
    vec2 mt;
    readMaterial(A, p, dpx, dpy, farK, mc, mt);
    vec3 colA = mc.rgb * mix(uClassC[cA].rgb, clamp(tint * uClassB[cA].rgb, 0.2, 5.0), max(A.z, sat));
    vec3 col = colA;
    vec2 tl = mt;
    float rg = uClassB[cA].a;
    float wr = A.w;
    float wt = uClassC[cA].a;
    if (cB != cA) {
      vec4 B = uClassA[cB];
      vec4 mc2;
      vec2 mt2;
      readMaterial(B, p, dpx, dpy, farK, mc2, mt2);
      vec3 colB = mc2.rgb * mix(uClassC[cB].rgb, clamp(tint * uClassB[cB].rgb, 0.2, 5.0), max(B.z, sat));
      // the higher material wins near the edge: grass tufts over sand, stones through soil
      float e = (wB / (wA + wB) - 0.5) * 2.0;
      float k = clamp(0.5 + (e + (mc2.a - mc.a) * 0.5) * 2.5, 0.0, 1.0);
      col = mix(colA, colB, k);
      tl = mix(mt, mt2, k);
      rg = mix(rg, uClassB[cB].a, k);
      wr = mix(wr, B.w, k);
      wt = mix(wt, uClassC[cB].a, k);
    }
    col *= 0.9 + 0.2 * nzFine.g;
    albedo = mix(tint, col, detail);
    tilt = tl * detail;
    rough = mix(rough, rg, detail);
    wetResp = mix(wetResp, wr, detail);
    water = wt * detail;
  }

  // wetness: everything under the last high-water mark is damp; near the water's edge a film of water lies on it
  float damp = smoothstep(-0.3, 0.2, uWet.x - h + (nz.b - 0.5) * 0.5) * wetResp;
  float level = smoothstep(0.86, 0.985, Ng.y);
  float film = damp * level * (1.0 - smoothstep(0.05, 1.6, h - uSeaLevel + (nzFine.r - 0.5) * 0.3));
  film = max(film, water);
  albedo *= mix(1.0, 0.62, damp);
  albedo = mix(albedo, vec3(0.012, 0.022, 0.02), water);

  vec3 N = normalize(vec3(Ng.x + tilt.x * (1.0 - 0.85 * film), Ng.y, Ng.z + tilt.y * (1.0 - 0.85 * film)));
  float ndl = max(dot(N, uKeyDir), 0.0);
  float ndv = max(dot(N, V), 1e-3);
  float sun = sunVisibilityDappled(vRel, vHeight);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * skyVisibility(vRel, vHeight);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb + lampLight(vRel) * (max(N.y, 0.0) / PI));

  // direct highlight (GGX), sharp on wet ground
  float r = mix(max(rough, 0.3), 0.09, film);
  float a2 = r * r * r * r;
  vec3 H = normalize(V + uKeyDir);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float kk = (r + 1.0) * (r + 1.0) * 0.125;
  float vis = 1.0 / ((ndl * (1.0 - kk) + kk) * (ndv * (1.0 - kk) + kk) * 4.0);
  float F0 = mix(0.035, 0.02, film);
  float Fh = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
  col += min(uKeyColor * (D * vis * Fh * ndl * sun), vec3(32.0)) * mix(0.35 + 0.65 * damp, 1.0, film);

  // the film mirrors the sky
  if (film > 0.001) {
    vec3 Rf = reflect(-V, N);
    Rf = normalize(vec3(Rf.x, max(Rf.y, 0.02), Rf.z));
    float Fs = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
    col = mix(col, skyViewRadiance(Rf), Fs * film);
  }

  col = applyAerial(col, vRel + vec3(0.0, uCam.y, 0.0), vec3(0.0, uCam.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;
