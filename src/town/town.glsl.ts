import { AERIAL_PARS } from '../sky/aerial.glsl';
import { SHADOW_PARS } from '../shadow/shadow.glsl';

/** room in the shaders' look-up tables */
export const MAX_SURFACES = 12;
export const MAX_WALLS = 12;
export const MAX_ROOFS = 8;
export const MAX_PAINTS = 16;

const COMMON = /* glsl */ `
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uCamY;

float hash1(float n) {
  return fract(sin(n) * 43758.5453123);
}
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// coverage of a band lo..hi by a pixel px wide at x
float band(float x, float lo, float hi, float px) {
  return clamp((x - lo) / px + 0.5, 0.0, 1.0) * clamp((hi - x) / px + 0.5, 0.0, 1.0);
}
// coverage of a line of half width w at distance d from the pixel; a line thinner than the pixel fades instead of flickering
float line(float d, float w, float px) {
  return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px);
}
// direct highlight (GGX) for a rough surface
float ggx(vec3 N, vec3 V, vec3 L, float rough, float f0) {
  vec3 H = normalize(V + L);
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 1e-3);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float a2 = rough * rough * rough * rough;
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float vis = 1.0 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k) * 4.0);
  float F = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
  return min(D * vis * F * ndl, 32.0);
}
`;

/**
 * Roads, pavements and paths: ribbons of quads lying on the ground (pipeline/town_mesh.py).
 * They are painted onto the terrain straight after it is drawn - blended, without writing
 * depth - so their edges can be soft and nothing fights with the ground beneath. The depth
 * test allows for the ground standing a little proud of the ribbon, more with distance, where
 * the terrain is drawn from coarser heights. Bridge decks are solid things and drawn as such
 * (SOLID).
 */
export const ROAD_VERT = /* glsl */ `
attribute vec4 aA;          // x, z (tile-local codes), height code, distance along the road (cm, wrapped)
attribute vec4 aB;          // distance across (cm + 32768), half width (cm), surface, flags
attribute vec4 aN;
uniform vec3 uOriginRel;    // tile origin - camera (y: -camera height)
uniform vec4 uQuant;        // x: metres per code, y: margin (m), z: metres per height code, w: height offset
uniform vec2 uRange;        // x: where the fade out starts (m), y: 1 / its length
uniform float uCurvature;
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec3 vRoad;         // across, along (m), half width (m)
varying float vFade;
flat varying vec2 vKind;    // surface, flags

void main() {
  vec3 local = vec3(aA.x * uQuant.x - uQuant.y, aA.z * uQuant.z + uQuant.w, aA.y * uQuant.x - uQuant.y);
  vec3 rel = uOriginRel + local;
  vHeight = local.y;
  float dist = length(rel);
  vFade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;
  vNormal = aN.xyz;
  vRoad = vec3((aB.x - 32768.0) * 0.01, aA.w * 0.01, aB.y * 0.01);
  vKind = aB.zw;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
#ifndef SOLID
  // test the depth of a point nearer the eye: as if the road lay "tol" higher than it does
  float tol = 0.05 + dist * 0.0016;
  float slant = max(abs(rel.y) / max(dist, 1e-3), 0.02);
  float b = min(tol / slant, dist * 0.6);
  vec4 near = projectionMatrix * vec4(mat3(viewMatrix) * (rel * (1.0 - b / max(dist, 1e-3))), 1.0);
  clip.z = near.z / near.w * clip.w;
#endif
  gl_Position = clip;
}
`;

export const ROAD_FRAG = /* glsl */ `
#define NSURF ${MAX_SURFACES}
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform sampler2D uNoise;
uniform vec4 uSurfA[NSURF];   // x: material layer, y: 1 / repeat (m), z: roughness, w: 1 when the pattern runs with the road
uniform vec4 uSurfB[NSURF];   // rgb: colour multiplier (moves the material's mean to the colour wanted)
uniform vec2 uUvOff;          // camera xz modulo 640 m
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec3 vRoad;
varying float vFade;
flat varying vec2 vKind;
${COMMON}
${AERIAL_PARS}
${SHADOW_PARS}

void main() {
  int kind = int(vKind.x + 0.5);
  int flags = int(vKind.y + 0.5);
  float u = vRoad.x;
  float v = vRoad.y;
  float halfW = vRoad.z;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec2 pw = vRel.xz + uUvOff;
  vec4 sa = uSurfA[kind];
  bool along = sa.w > 0.5;
  vec2 tuv = (along ? vec2(u, v) : pw) * sa.y;
  vec2 gx = dFdx(tuv);
  vec2 gy = dFdy(tuv);
  float pu = fwidth(u) + 1e-4;
  float pv = fwidth(v) + 1e-4;
  vec4 nz = texture2D(uNoise, pw / 37.0);
  vec4 nf = texture2D(uNoise, pw / 4.3);

  vec4 mc = textureGrad(uMatA, vec3(tuv, sa.x), gx, gy);
  vec2 mn = textureGrad(uMatN, vec3(tuv, sa.x), gx, gy).rg * 2.0 - 1.0;
  float farK = along ? 0.0 : clamp((dist - 14.0) / 40.0, 0.0, 1.0);
  if (farK > 0.0) {
    // further off, the same scan laid larger and turned: the repeat of the first does not show
    const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec4 m2 = textureGrad(uMatA, vec3((R * tuv) * 0.125, sa.x), (R * gx) * 0.125, (R * gy) * 0.125);
    mc = mix(mc, m2, farK);
    mn *= 1.0 - farK;
  }
  vec3 albedo = mc.rgb * uSurfB[kind].rgb;
  float rough = sa.z;

  bool bridge = (flags & 16) != 0;
  bool junction = (flags & 32) != 0;
  bool pavement = (flags & 256) != 0;
  bool carriage = !pavement && kind <= 5;
  bool tarmac = carriage && kind <= 1;
  float au = abs(u);
  float edge = halfW - au;          // metres in from the edge of the ribbon

  float alpha = vFade;
  if (tarmac) {
    // laid in patches, of different ages
    albedo *= 0.84 + 0.3 * nz.r;
    albedo *= 0.93 + 0.14 * nf.g;
    // where the wheels run the stone is polished: a little lighter, a little smoother
    float lane = halfW >= 2.3 ? au - halfW * 0.5 : u;
    float track = 1.0 - smoothstep(0.12, 0.5, abs(abs(lane) - 0.82));
    track *= step(1.7, halfW) * (0.5 + 0.5 * nz.g);
    albedo *= 1.0 + 0.09 * track;
    rough -= 0.1 * track;

    // paint
    if (!junction && pu < 0.6) {
      float wear = 0.55 + 0.45 * smoothstep(0.2, 0.75, nf.b + (mc.a - 0.5) * 0.5);
      float white = 0.0;
      float yellow = 0.0;
      if ((flags & 1) != 0) {
        // centre line: 2 m marks, 4 m gaps
        float ph = mod(v + 1.0, 6.0);
        white = line(u, 0.05, pu) * band(ph, 1.0, 3.0, pv);
      }
      if ((flags & 8) != 0) {
        float ph = mod(v + 1.0, 6.0);
        white = max(white, line(u, 0.05, pu) * band(ph, 1.0, 2.0, pv));
      }
      if ((flags & 2) != 0) white = max(white, line(edge - 0.28, 0.05, pu));
      if ((flags & 4) != 0) yellow = line(edge - 0.24, 0.04, pu);
      float fadeP = 1.0 - smoothstep(0.3, 0.6, pu);
      albedo = mix(albedo, vec3(0.58, 0.58, 0.55) * (0.8 + 0.3 * mc.a), white * wear * fadeP);
      albedo = mix(albedo, vec3(0.56, 0.38, 0.045) * (0.8 + 0.3 * mc.a), yellow * wear * fadeP);
      rough = mix(rough, 0.6, max(white, yellow) * wear * fadeP);
    }
  } else if (kind == 7 || kind == 8) {
    // a painted line across the road
    albedo = mix(mc.rgb * uSurfB[0].rgb, albedo * (0.8 + 0.3 * mc.a), 0.6 + 0.4 * smoothstep(0.2, 0.75, nf.b + (mc.a - 0.5) * 0.5));
    alpha *= band(v, 0.0, 0.2, pv);
  } else if (kind == 6) {
    // kerb stones, about a yard long
    float joint = line(abs(fract(v / 0.9) - 0.5) * 0.9 - 0.45, 0.008, pv);
    albedo *= (0.85 + 0.3 * nf.r) * (1.0 - 0.5 * joint);
  } else {
    albedo *= 0.86 + 0.28 * nz.r;
  }

  if (kind <= 5) {
    // the edges gather dirt, moss and leaves
    float rag = (nf.r - 0.5) * 0.5 + (nz.g - 0.5) * 0.35;
    float grime = 1.0 - smoothstep(0.02, 0.5, edge + rag * 0.4);
    albedo = mix(albedo, albedo * vec3(0.62, 0.6, 0.5), grime * 0.55);
    rough = mix(rough, 0.95, grime * 0.5);
    if (!bridge) {
      bool kerbed = pavement || (u > 0.0 ? (flags & 64) != 0 : (flags & 128) != 0);
      if (kerbed) {
        if (pavement) alpha *= clamp(edge / pu + 0.5, 0.0, 1.0);
      } else {
        // no kerb: the verge creeps over the edge, here more and there less
        float amp = min(0.42, halfW * 0.28);
        float lip = edge - amp * (0.35 + rag * 1.3);
        alpha *= smoothstep(-0.02, 0.1 + pu, lip);
      }
    }
  }
  if (alpha <= 0.003) discard;

  vec3 Ng = normalize(vNormal);
#ifdef SOLID
  if (!gl_FrontFacing) Ng = -Ng;
#endif
  // the relief of the surface, in a frame built from how the texture lies on screen
  vec3 dp1 = dFdx(vRel);
  vec3 dp2 = dFdy(vRel);
  vec3 dp2perp = cross(dp2, Ng);
  vec3 dp1perp = cross(Ng, dp1);
  vec3 T = dp2perp * gx.x + dp1perp * gy.x;
  vec3 B = dp2perp * gx.y + dp1perp * gy.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  vec3 N = normalize(Ng + (T * mn.x - B * mn.y) * (inv * 0.9));

  float ndl = max(dot(N, uKeyDir), 0.0);
  float sun = sunVisibilityDappled(vRel, vHeight);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * skyVisibility(vRel, vHeight);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb);
  col += uKeyColor * (ggx(N, V, uKeyDir, clamp(rough, 0.3, 1.0), 0.035) * sun * 0.6);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
#ifdef SOLID
  gl_FragColor = vec4(col, 1.0);
#else
  gl_FragColor = vec4(col, alpha);
#endif
}
`;

/**
 * Buildings: plain boxes with roofs as far as the geometry goes (pipeline/town_mesh.py); all
 * that makes a wall a facade - windows set back in their reveals, sills, doors, shop fronts -
 * is drawn here, laid out from the length of the wall, the number of storeys and their height,
 * and a number that is the building's own.
 */
export const BUILDING_VERT = /* glsl */ `
attribute vec4 aP;          // x, z (tile-local codes), height code, normal (octahedral, 2 x 8 bit)
attribute vec4 aQ;          // u, v (cm + 32768), material | flags << 8, wall length (0.25 m) | storeys << 8
attribute vec2 aR;          // storey height (5 cm steps from 2 m) | seed << 8, colour (5-6-5, square roots)
uniform vec3 uOriginRel;
uniform vec4 uQuant;
uniform vec2 uRange;
uniform float uCurvature;
uniform float uShowInferred;
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec2 vUv;
varying float vFade;
flat varying vec2 vMat;     // material, flags
flat varying vec4 vWall;    // length (m), storeys, storey height (m), seed
flat varying vec3 vColour;

void main() {
  float flags = floor(aQ.z / 256.0);
  if (uShowInferred < 0.5 && mod(floor(flags * 0.5), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 local = vec3(aP.x * uQuant.x - uQuant.y, aP.z * uQuant.z + uQuant.w, aP.y * uQuant.x - uQuant.y);
  vec3 rel = uOriginRel + local;
  vHeight = local.y;
  float dist = length(rel);
  vFade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;

  float nb = floor(aP.w / 256.0);
  vec2 e = vec2(aP.w - nb * 256.0, nb) / 255.0 * 2.0 - 1.0;
  vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  float t = max(-n.y, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.z += n.z >= 0.0 ? -t : t;
  vNormal = normalize(n);

  vUv = (aQ.xy - 32768.0) * 0.01;
  vMat = vec2(aQ.z - flags * 256.0, flags);
  float storeys = floor(aQ.w / 256.0);
  float seed = floor(aR.x / 256.0);
  vWall = vec4((aQ.w - storeys * 256.0) * 0.25, storeys, 2.0 + (aR.x - seed * 256.0) * 0.05, seed);
  float r5 = floor(aR.y / 2048.0);
  float g6 = floor((aR.y - r5 * 2048.0) / 32.0);
  float b5 = aR.y - r5 * 2048.0 - g6 * 32.0;
  vec3 c = vec3(r5 / 31.0, g6 / 63.0, b5 / 31.0);
  vColour = c * c;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`;

export const BUILDING_FRAG = /* glsl */ `
#define NWALL ${MAX_WALLS}
#define NROOF ${MAX_ROOFS}
#define NPAINT ${MAX_PAINTS}
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform sampler2D uNoise;
uniform vec4 uWallA[NWALL];   // x: material layer, y: 1 / repeat (m), z: roughness, w: 1 when the wall is painted the building's colour
uniform vec4 uWallB[NWALL];   // rgb: colour multiplier
uniform vec4 uRoofA[NROOF];
uniform vec4 uRoofB[NROOF];
uniform vec3 uPaint[NPAINT];  // the colours houses are painted
uniform vec4 uNight;          // x: share of windows with a light on, y: their radiance, z: share of shop windows lit, w: their radiance
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec2 vUv;
varying float vFade;
flat varying vec2 vMat;
flat varying vec4 vWall;
flat varying vec3 vColour;
${COMMON}
${AERIAL_PARS}
${SHADOW_PARS}

const vec3 UP = vec3(0.0, 1.0, 0.0);

vec3 lit(vec3 albedo, vec3 N, float sun, float ao) {
  float ndl = max(dot(N, uKeyDir), 0.0);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * ao;
  return albedo * (uKeyColor * (ndl * sun / PI) + amb);
}

// What a pane of glass shows of the world in front of it: sky above, and below it the roofs
// and trees across the way and the street.
vec3 mirrored(vec3 R, float seed) {
  vec3 sky = skyViewRadiance(normalize(vec3(R.x, max(R.y, 0.03), R.z)));
  float az = atan(R.x, R.z);
  vec2 nz = textureLod(uNoise, vec2(az * 0.31 + seed * 0.013, 0.37), 0.0).rg;
  // the skyline across the way
  float roofs = 0.06 + 0.42 * nz.r;
  // the fronts over there face back this way: sunlit if the sun is behind the glass
  vec3 n2 = normalize(vec3(-R.x, 0.0, -R.z) + vec3(1.0e-4, 0.0, 0.0));
  vec3 amb = 0.5 * (uAmbientSky + uAmbientGround);
  vec3 across = vec3(0.46, 0.44, 0.4) * (0.55 + 0.6 * nz.g) * (amb + uKeyColor * (max(dot(n2, uKeyDir), 0.0) * 0.55 / PI));
  vec3 street = vec3(0.17, 0.165, 0.16) * (uAmbientSky + uKeyColor * (max(uKeyDir.y, 0.0) * 0.6 / PI));
  vec3 low = mix(street, across, smoothstep(-0.07, 0.01, R.y));
  return mix(low, sky, smoothstep(roofs - 0.015, roofs + 0.015, R.y));
}

float fresnelGlass(vec3 N, vec3 V) {
  // (a pane has two faces)
  return min(1.0, (0.045 + 0.955 * pow(1.0 - max(dot(N, V), 0.0), 5.0)) * 1.7);
}

// A pane of a glasshouse: plants behind it, whitened in places against the sun.
vec3 glasshouse(vec3 N, vec3 V, vec4 nz, float sun, float seed, float bar) {
  vec3 R = reflect(-V, N);
  float F = fresnelGlass(N, V);
  vec3 irr = uKeyColor * (max(dot(N, uKeyDir), 0.0) * sun / PI) + mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  float wash = smoothstep(0.35, 0.75, nz.r + 0.3 * nz.b);
  vec3 inside = irr * mix(vec3(0.05, 0.085, 0.03) * (0.5 + nz.g), vec3(0.42, 0.44, 0.42), wash * 0.65);
  vec3 pane = mix(inside, mirrored(R, seed), F) + uKeyColor * (pow(max(dot(R, uKeyDir), 0.0), 1800.0) * 120.0 * sun * F);
  return mix(pane, lit(vec3(0.5, 0.52, 0.52), N, sun, 1.0), bar);
}

void main() {
  if (vFade < 1.0 && hash2(gl_FragCoord.xy) >= vFade) discard;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec3 Ng = normalize(vNormal);
  bool back = !gl_FrontFacing;
  if (back) Ng = -Ng;
  int mat = int(vMat.x + 0.5);
  int flags = int(vMat.y + 0.5);
  int style = (flags >> 2) & 7;
  bool isRoof = (flags & 1) != 0;
  float seed = vWall.w;

  vec4 look = isRoof ? uRoofA[mat] : uWallA[mat];
  vec3 lookB = isRoof ? uRoofB[mat].rgb : uWallB[mat].rgb;
  // (the pictures have their top at v = 0: turned over, so that courses and laps lie the right way up)
  vec2 muv = vec2(vUv.x, -vUv.y) * look.y + vec2(fract(seed * 0.137), fract(seed * 0.291));
  vec2 gx = dFdx(muv);
  vec2 gy = dFdy(muv);
  vec4 tex = textureGrad(uMatA, vec3(muv, look.x), gx, gy);
  vec2 tn = textureGrad(uMatN, vec3(muv, look.x), gx, gy).rg * 2.0 - 1.0;
  vec4 nz = texture2D(uNoise, vUv * 0.043 + seed * 0.61);
  vec4 nf = texture2D(uNoise, vUv * 0.31 + seed * 0.27);
  float pu = fwidth(vUv.x) + 1e-4;
  float pv = fwidth(vUv.y) + 1e-4;
  vec3 detail = tex.rgb * lookB;
  bool glassy = style == 4 && (isRoof || vUv.y > 0.32);

  vec3 col;
  if (isRoof) {
    // ----------------------------------------------------------------------------------- roofs
    vec3 albedo = detail * (0.84 + 0.3 * fract(seed * 0.618)) * (0.92 + 0.16 * nz.r);
    float rough = look.z;
    float nk = 0.9;
    if (mat == 4) {
      // a flat roof: felt and chippings, darker where water stands
      albedo *= (0.86 + 0.2 * nf.g) * (1.0 - 0.22 * smoothstep(0.55, 0.8, nz.g));
      nk = 0.4;
    } else if (mat != 5) {
      // lichen, more on some roofs than others
      float lichen = smoothstep(0.62, 0.9, nf.g * 0.7 + nz.b * 0.5) * fract(seed * 0.377);
      albedo = mix(albedo, vec3(0.2, 0.19, 0.1) * (0.6 + 0.8 * tex.a), lichen * 0.45);
    }
    vec3 N = Ng;
    if (back) {
      // seen from below: the boards under the eaves
      albedo = vec3(0.5, 0.5, 0.48);
      rough = 0.9;
    } else {
      vec3 dp1 = dFdx(vRel);
      vec3 dp2 = dFdy(vRel);
      vec3 dp2perp = cross(dp2, Ng);
      vec3 dp1perp = cross(Ng, dp1);
      vec3 T = dp2perp * gx.x + dp1perp * gy.x;
      vec3 B = dp2perp * gx.y + dp1perp * gy.y;
      float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
      N = normalize(Ng + (T * tn.x - B * tn.y) * (inv * nk));
    }
    float sun = back ? 0.0 : sunVisibilitySloped(vRel, vHeight, sqrt(max(1.0 - Ng.y * Ng.y, 0.0)) / max(Ng.y, 0.2));
    if (glassy) {
      float bar = max(line(abs(fract(vUv.x / 0.74) - 0.5) * 0.74 - 0.37, 0.022, pu), line(abs(fract(vUv.y / 1.9) - 0.5) * 1.9 - 0.95, 0.03, pv));
      col = glasshouse(Ng, V, nz, sun, seed, bar);
    } else {
      col = lit(albedo, N, sun, back ? 0.6 : 1.0);
      col += uKeyColor * (ggx(N, V, uKeyDir, clamp(rough, 0.3, 1.0), 0.04) * sun * 0.5);
    }
  } else {
    // ----------------------------------------------------------------------------------- walls
    float v = vUv.y;
    float storeys = vWall.y;
    float fh = vWall.z;
    vec3 T = normalize(cross(UP, Ng));          // along the wall, to the right as seen from outside
    bool painted = look.w > 0.5;

    // A long painted front is a row of houses: each its own colour, its own windows and door.
    float u = vUv.x;
    float L = vWall.x;
    float sp = seed;                             // the number the house goes by
    vec3 paint = vColour;
    float pipe = 0.0;
    if (painted && style <= 1 && mat <= 1 && L > 11.0) {
      float n = max(1.0, floor(L / (5.4 + 2.6 * fract(seed * 0.377)) + 0.5));
      float w = L / n;
      float k = clamp(floor(u / w), 0.0, n - 1.0);
      sp = seed + k * 17.0 + 3.0;
      paint = uPaint[int(hash2(vec2(k * 3.3 + 1.7, seed)) * float(NPAINT - 1) + 0.5)];
      u -= k * w;
      L = w;
      // a rainwater pipe down the join
      pipe = line(u - 0.14, 0.035, pu) * step(0.5, k) * (1.0 - smoothstep(0.05, 0.2, pu));
    }
    float lq = L * 4.0 + sp;

    vec3 wall = painted ? detail * paint * 0.9 : detail * (0.86 + 0.28 * fract(seed * 0.7548)) * mix(vec3(1.0), vec3(0.95, 1.0, 1.05), fract(seed * 0.5698));
    wall *= 0.9 + 0.2 * nz.r;
    // the foot of the wall: splashed by the rain, damp
    wall *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.55, v + (nz.b - 0.5) * 0.3));
    // and streaks where the rain runs off the roof
    wall *= 1.0 - 0.1 * smoothstep(0.55, 0.9, textureLod(uNoise, vec2(vUv.x * 0.9, v * 0.035) + seed * 0.19, 0.0).g);
    vec3 Nw = normalize(Ng + (T * tn.x + UP * tn.y) * 0.8);
    float roughW = look.z;
    float specW = 0.0;

    if (mat == 7) {
      // profiled steel sheet on a low wall of blocks
      float base = 1.0 - smoothstep(0.72, 0.74 + pv, v);
      float rib = cos(u * 31.416);
      Nw = normalize(Ng + T * (rib * 0.3 * (1.0 - base) * (1.0 - smoothstep(0.02, 0.12, pu))));
      wall = mix(wall * (0.95 + 0.05 * rib), vec3(0.27, 0.26, 0.24) * (0.8 + 0.4 * nz.g), base);
      roughW = mix(0.45, 0.9, base);
      specW = 0.5 * (1.0 - base);
    } else if (style == 7) {
      // a bunker: board-marked concrete, streaked by eighty winters
      float streak = textureLod(uNoise, vec2(u * 0.31, v * 0.017) + seed * 0.17, 0.0).r;
      float boards = line(abs(fract(v / 0.32) - 0.5) * 0.32 - 0.16, 0.012, pv);
      wall = detail * vec3(0.85, 0.8, 0.72) * (0.62 + 0.6 * streak) * (0.85 + 0.3 * nz.g) * (1.0 - 0.18 * boards);
      wall = mix(wall, vec3(0.1, 0.12, 0.05), smoothstep(0.62, 0.9, nz.b + 0.3 * streak) * 0.5);
    } else if (painted && style <= 1 && fract(sp * 0.911) < 0.4) {
      // a painted plinth
      float pl = 1.0 - smoothstep(0.42, 0.42 + pv, v);
      wall = mix(wall, detail * mix(vec3(0.1, 0.1, 0.105), paint * 0.45, fract(sp * 0.353)), pl);
    }
    wall = mix(wall, vec3(0.03, 0.03, 0.032), pipe);

    // sunlight on the wall: followed towards the sun from a point clear of the building itself
    float ndlW = dot(Ng, uKeyDir);
    float sunW = ndlW > 0.0 ? sunVisibilityWall(vRel, vHeight, Ng) : 0.0;
    // less of the sky is seen from the foot of a wall than from its top
    float ao = mix(0.72, 1.0, smoothstep(0.0, 3.0, v));

    // --- openings --------------------------------------------------------------------------
    float bay = 3.1;
    float ww = 1.15;
    float wh = 1.3;
    float sill = 0.95;
    float blank = 0.2;
    float doorP = 0.42;
    if (style == 1) { bay = 2.6; ww = 1.0; wh = 1.65; sill = 0.8; blank = 0.07; doorP = 0.75; }
    else if (style == 2) { bay = 3.2; ww = 2.3; wh = 1.5; sill = 0.95; blank = 0.04; doorP = 0.3; }
    else if (style == 5) { bay = 4.4; ww = 1.1; wh = max(storeys * fh - 2.8, 1.4); sill = 1.7; blank = 0.08; doorP = 0.25; }
    bool windowed = style <= 2 || style == 5;
    float sh = style == 5 ? storeys * fh : fh;
    float nst = style == 5 ? 1.0 : storeys;
    bay *= 0.9 + 0.22 * fract(sp * 0.3183);
    ww *= 0.92 + 0.18 * fract(sp * 0.7071);
    float nb = max(1.0, floor(L / bay + 0.5));
    float bw = L / nb;
    float bi = floor(u / bw);
    float bu = u - (bi + 0.5) * bw;
    float si = floor(v / sh);
    float sv = v - si * sh;
    ww = min(ww, bw - 0.8);

    int otype = 0;        // 1 window, 2 door, 3 shop window, 4 a wide door (garage, shed)
    float cx = 0.0;       // across, from the middle of the opening
    float cy = 0.0;       // up, from its foot
    float hw = 0.0;
    float oh = 0.0;
    float depth = 0.1;
    float wHash = hash2(vec2(bi * 7.13 + sp, si * 3.7 + lq));
    // (a shopping street has shops in every house; elsewhere in town, in some)
    bool shop = style == 1 && ((flags & 32) != 0 || hash1(sp * 0.4142) < 0.3) && L > 3.5;
    bool ground = si > -0.5 && si < 0.5;
    if (windowed && L > 1.7 && si > -0.5 && si < nst - 0.5 && hash2(vec2(sp, lq)) > (style == 0 ? 0.16 : 0.05)) {
      float doorBay = floor(hash2(vec2(lq, sp * 1.31)) * nb);
      bool door = ground && L > 2.6 && abs(bi - doorBay) < 0.5 && hash2(vec2(sp * 0.77, lq * 1.9)) < doorP;
      float y0 = sill;
      if (shop && ground) {
        otype = 3;
        hw = bw * 0.5 - 0.22;
        y0 = door ? 0.08 : 0.5;
        oh = sh - y0 - 0.8;
        depth = 0.06;
      } else if (door) {
        otype = 2;
        hw = 0.47;
        y0 = 0.14;
        oh = 2.06;
        depth = 0.13;
      } else if (wHash > blank && ww > 0.55) {
        otype = 1;
        hw = ww * 0.5;
        oh = min(wh, sh - sill - 0.3);
        depth = painted ? 0.09 : 0.17;
        if (style == 0 && ground && wHash > 0.8 && bw > 3.0) hw = min(hw * 1.6, bw * 0.5 - 0.45);
      }
      cx = bu;
      cy = sv - y0;
    } else if (style == 3 && L >= 6.0 && v < fh && hash2(vec2(seed * 1.9, lq)) < 0.45) {
      otype = 4;
      hw = L < 9.0 ? 1.6 : 2.2;
      oh = min(4.2, fh - 0.5);
      cx = u - L * 0.5;
      cy = v - 0.02;
      depth = 0.1;
    } else if (style == 6 && storeys < 1.5 && L > 2.7 && L < 6.6 && v < fh && hash2(vec2(seed * 2.3, lq)) < 0.3) {
      otype = 4;
      hw = min(1.15, L * 0.5 - 0.25);
      oh = 2.0;
      cx = u - L * 0.5;
      cy = v - 0.02;
      depth = 0.08;
    }
    // far away the openings stop being drawn one by one and tint the wall instead
    float lodK = smoothstep(0.35, 0.9, 2.0 * max(pu / bw, pv / sh));
    depth *= 1.0 - smoothstep(70.0, 140.0, dist);

    float mOpen = 0.0;
    if (otype != 0) mOpen = band(cx, -hw, hw, pu) * band(cy, 0.0, oh, pv);

    if (shop && ground) {
      // the fascia over a shop front, with its name
      float fy = sv - (sh - 0.46);
      float fm = band(fy, -0.3, 0.3, pv) * band(u, 0.12, L - 0.12, pu);
      int fc = int(hash1(sp * 0.9173) * 6.0);
      vec3 board = fc == 0 ? vec3(0.02, 0.07, 0.045) : fc == 1 ? vec3(0.015, 0.03, 0.09) : fc == 2 ? vec3(0.13, 0.015, 0.02) : fc == 3 ? vec3(0.02, 0.02, 0.022) : fc == 4 ? vec3(0.55, 0.5, 0.38) : vec3(0.03, 0.11, 0.12);
      vec3 ink = fc == 4 ? vec3(0.04, 0.03, 0.03) : vec3(0.72, 0.62, 0.36);
      float fx = u - L * 0.5;
      float len = min(L * 0.5 - 0.5, 0.7 + 2.0 * hash1(sp * 0.2931));
      float cw = 0.16;
      float cell = floor((fx + len) / cw);
      vec2 sub = floor(vec2(fract((fx + len) / cw) * 4.0, (fy + 0.1) / 0.2 * 5.0));
      float glyph = step(0.3, hash2(vec2(cell, sp))) * step(sub.x, 2.5) * step(0.4, hash2(sub + vec2(cell * 7.1, sp)));
      glyph *= band(fx, -len, len, pu) * band(fy, -0.1, 0.1, pv) * (1.0 - smoothstep(0.02, 0.06, pu));
      wall = mix(wall, mix(board * (0.8 + 0.4 * tex.a), ink, glyph), fm);
      // and the riser under the window
      wall = mix(wall, board * (0.8 + 0.4 * tex.a), band(sv, 0.0, 0.5, pv) * band(abs(bu), 0.0, bw * 0.5 - 0.22, pu) * 0.85);
    } else if (style == 1 && painted && storeys > 1.5) {
      // a moulded band under the eaves of a town house
      float y = v - storeys * fh;
      wall = mix(wall, wall * 1.12, band(y, -0.22, -0.04, pv));
      wall *= 1.0 - 0.3 * band(y, -0.3, -0.22, pv);
    }
    if (otype == 1) {
      float inX = band(cx, -hw - 0.11, hw + 0.11, pu);
      bool stone = !painted && mat <= 5;
      if (stone) {
        // a dressed stone lintel and sill
        float m = inX * max(band(cy, oh, oh + 0.2, pv), band(cy, -0.1, 0.0, pv));
        wall = mix(wall, vec3(0.4, 0.36, 0.32) * (0.75 + 0.5 * tex.a), m * 0.85);
      } else if (fract(sp * 0.4409) < 0.45) {
        // a raised band round the opening, picked out in white
        float m = inX * band(cy, -0.08, oh + 0.11, pv);
        wall = mix(wall, vec3(0.74, 0.74, 0.71) * (0.9 + 0.2 * tex.a), m);
      }
      float ms = band(cx, -hw - 0.07, hw + 0.07, pu) * band(cy, -0.075, 0.0, pv);
      wall = mix(wall, (stone ? vec3(0.42, 0.38, 0.34) : vec3(0.7, 0.7, 0.67)) * (0.85 + 0.3 * tex.a), ms);
      Nw = normalize(mix(Nw, normalize(Ng + UP * 1.2), ms));
      // the sill throws a line of shade, and sheds its dirt down the wall
      wall *= 1.0 - 0.4 * band(cx, -hw - 0.07, hw + 0.07, pu) * band(cy, -0.14, -0.075, pv);
      wall *= 1.0 - 0.1 * band(abs(cx), hw - 0.12, hw + 0.1, pu) * (1.0 - smoothstep(-0.9, -0.1, cy)) * step(cy, -0.075) * nf.r * 2.0;
    }

    col = lit(wall, Nw, sunW, ao);
    if (specW > 0.0) col += uKeyColor * (ggx(Nw, V, uKeyDir, roughW, 0.04) * sunW * specW);

    if (glassy) {
      float bar = max(line(abs(fract(u / 0.74) - 0.5) * 0.74 - 0.37, 0.022, pu), max(line(v - 1.25, 0.025, pv), line(v - 0.34, 0.03, pv)));
      col = glasshouse(Ng, V, nz, sunW, seed, bar);
    } else if (mOpen > 0.0) {
      // what is seen in the opening: the glass stands back from the face of the wall
      vec3 Vt = vec3(dot(V, T), dot(V, UP), max(dot(V, Ng), 0.08));
      vec2 p = vec2(cx, cy) - Vt.xy / Vt.z * depth;
      float pe = max(pu, pv);
      float ex = abs(p.x) - hw;
      float e0 = -p.y;
      float e1 = p.y - oh;
      float mReveal = clamp(max(ex, max(e0, e1)) / pe + 0.5, 0.0, 1.0);
      vec3 nR = ex > max(e0, e1) ? T * -sign(p.x) : (e0 > e1 ? UP : -UP);
      vec3 reveal = lit(wall, nR, sunW, 0.6);
      p = vec2(clamp(p.x, -hw, hw), clamp(p.y, 0.0, oh));

      // the head and the jambs shade the glass
      vec3 Lt = vec3(dot(uKeyDir, T), dot(uKeyDir, UP), ndlW);
      float open = 1.0;
      if (Lt.z > 0.0) {
        vec2 q = p + Lt.xy / max(Lt.z, 0.05) * depth;
        open = 1.0 - clamp(max(abs(q.x) - hw, max(-q.y, q.y - oh)) / (pe * 1.5) + 0.5, 0.0, 1.0);
      }
      float sunG = sunW * open;
      vec3 irr = uKeyColor * (max(ndlW, 0.0) * sunG / PI) + mix(uAmbientGround, uAmbientSky, 0.5) * ao;
      // no two panes lie quite in one plane: each shows a slightly different piece of sky
      vec3 Ngl = normalize(Ng + T * ((fract(wHash * 13.7) - 0.5) * 0.07) + UP * ((fract(wHash * 29.3) - 0.5) * 0.07));
      vec3 R = reflect(-V, Ngl);
      float F = fresnelGlass(Ng, V);
      vec3 mirror = mirrored(R, sp + bi);
      vec3 glint = uKeyColor * (pow(max(dot(R, uKeyDir), 0.0), 2200.0) * 160.0 * sunW * F);
      float edgeD = min(hw - abs(p.x), min(p.y, oh - p.y));
      vec3 content;

      if (otype == 1) {
        bool sash = style == 1 || style == 5 || fract(sp * 0.2718) < 0.45;
        float fb = style == 2 ? 0.045 : 0.06;
        float mFrame = 1.0 - clamp((edgeD - fb) / pe + 0.5, 0.0, 1.0);
        if (pe < 0.08) {
          float bars = 0.0;
          if (style == 2) {
            bars = line(abs(fract(p.x / 1.15) - 0.5) * 1.15 - 0.575, 0.025, pu);
          } else if (sash) {
            bars = line(p.y - oh * 0.5, 0.022, pv);
            if (fract(sp * 0.8414) < 0.55) {
              bars = max(bars, line(p.x, 0.012, pu));
              if (style != 0) bars = max(bars, max(line(p.y - oh * 0.25, 0.012, pv), line(p.y - oh * 0.75, 0.012, pv)));
            }
          } else {
            if (hw > 0.5) bars = line(p.x, 0.028, pu);
            if (fract(sp * 0.5772) < 0.5) bars = max(bars, line(p.y - oh * 0.72, 0.022, pv));
          }
          mFrame = max(mFrame, bars);
        }
        float fk = fract(sp * 0.1234);
        vec3 frame = style == 2 ? (fk < 0.7 ? vec3(0.05, 0.055, 0.06) : vec3(0.45)) : (fk < 0.72 ? vec3(0.72, 0.72, 0.7) : fk < 0.86 ? vec3(0.05, 0.055, 0.06) : vec3(0.15, 0.09, 0.05));

        // what stands behind the glass
        float kindW = hash2(vec2(wHash * 91.7, sp));
        vec3 inside = irr * 0.035;
        if (kindW < 0.32) {
          // net curtains
          inside = irr * vec3(0.5, 0.5, 0.47) * (0.85 + 0.15 * sin(p.x * 55.0 + wHash * 20.0));
        } else if (kindW < 0.55) {
          // curtains drawn back to the sides
          float dr = smoothstep(0.55, 0.62, abs(p.x) / hw + 0.06 * sin(p.y * 9.0));
          vec3 cloth = mix(vec3(0.3, 0.26, 0.2), vec3(0.2, 0.08, 0.07), step(0.5, fract(wHash * 13.3)));
          inside = mix(inside, irr * cloth * (0.7 + 0.3 * sin(p.x * 40.0)), dr);
        } else if (kindW < 0.7) {
          // a blind part of the way down
          float bl = step(oh * (0.35 + 0.5 * fract(wHash * 5.7)), p.y);
          inside = mix(inside, irr * vec3(0.46, 0.44, 0.38), bl);
        }
        // a light on in the room
        float litK = step(hash2(vec2(wHash * 37.1, sp * 0.33)), uNight.x);
        if (litK > 0.0) {
          vec3 lamp = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.8, 0.58), fract(wHash * 3.1));
          float drawn = step(0.45, fract(wHash * 7.9));
          float fall = mix(0.55 + 0.45 * smoothstep(0.0, oh, p.y), 0.6 + 0.12 * sin(p.x * 50.0), drawn);
          inside = inside * (1.0 - 0.6 * drawn) + lamp * (uNight.y * fall * mix(1.0, 0.55, drawn));
        }
        vec3 glass = mix(inside, mirror, F) + glint;
        content = mix(glass, lit(frame, Ng, sunG, 0.85), mFrame);
      } else if (otype == 2) {
        // a front door
        float mFrame = 1.0 - clamp((min(hw - abs(p.x), oh - p.y) - 0.055) / pe + 0.5, 0.0, 1.0);
        int di = int(fract(sp * 0.6391) * 7.0);
        vec3 leaf = di == 0 ? vec3(0.02, 0.035, 0.1) : di == 1 ? vec3(0.02, 0.02, 0.022) : di == 2 ? vec3(0.2, 0.02, 0.02) : di == 3 ? vec3(0.03, 0.09, 0.045) : di == 4 ? vec3(0.66, 0.66, 0.63) : di == 5 ? vec3(0.19, 0.1, 0.045) : vec3(0.2, 0.22, 0.24);
        // panels: two across, three up
        vec2 g = vec2(abs(p.x) / hw, p.y / oh);
        float px = abs(g.x - 0.52) * hw;
        float row = g.y < 0.34 ? abs(g.y - 0.19) * oh - 0.24 : g.y < 0.66 ? abs(g.y - 0.5) * oh - 0.26 : abs(g.y - 0.81) * oh - 0.2;
        float groove = line(max(px - 0.14, row), 0.012, pe) * step(pe, 0.03);
        vec3 door = lit(leaf * (1.0 - 0.45 * groove), Ng, sunG, 0.8) + uKeyColor * (ggx(Ng, V, uKeyDir, 0.35, 0.04) * sunG * 0.5);
        if (style == 1 && fract(sp * 0.2817) < 0.6) {
          // a fanlight over it
          float fan = band(p.y, oh - 0.3, oh - 0.06, pv) * band(abs(p.x), 0.0, hw - 0.06, pu);
          door = mix(door, mix(irr * 0.04, mirror, F), fan);
        }
        content = mix(door, lit(vec3(0.72, 0.72, 0.7), Ng, sunG, 0.85), mFrame);
      } else if (otype == 3) {
        // a shop window: things on show, lit from inside
        float mFrame = 1.0 - clamp((edgeD - 0.05) / pe + 0.5, 0.0, 1.0);
        // the display: a low platform with things on it, a back wall, lights in the ceiling
        vec2 cellS = floor(vec2((p.x + bi * 7.0) * 1.3, 0.0));
        float h = hash2(cellS + sp);
        float tall = (0.35 + 0.9 * fract(h * 5.3)) * step(0.35, h);
        float thing = band(p.y, 0.0, tall, pv) * band(abs(fract((p.x + bi * 7.0) * 1.3) - 0.5), 0.0, 0.18 + 0.2 * fract(h * 9.1), pu * 1.3) * (1.0 - smoothstep(0.03, 0.1, pe));
        vec3 goods = vec3(fract(h * 7.3), fract(h * 13.7), fract(h * 3.1)) * 0.35 + 0.12;
        vec3 back = vec3(0.34, 0.32, 0.29) * (0.55 + 0.45 * smoothstep(0.0, oh, p.y)) * (0.9 + 0.2 * hash1(sp * 0.731));
        float litS = step(hash1(sp * 0.557), uNight.z);
        vec3 inside = (irr * 0.1 + vec3(1.0, 0.93, 0.82) * (uNight.w * litS)) * mix(back, goods, thing);
        vec3 glass = mix(inside, mirror, F) + glint;
        content = mix(glass, lit(vec3(0.04, 0.04, 0.045), Ng, sunG, 0.85), mFrame);
      } else {
        // a roller or an up-and-over door
        float slat = style == 3 ? cos(p.y * 62.83) : cos(p.y * 12.566);
        float fk = fract(seed * 0.3371);
        vec3 leaf = style == 3 ? vColour * 0.8 : (fk < 0.45 ? vec3(0.66, 0.66, 0.63) : fk < 0.7 ? vec3(0.03, 0.08, 0.04) : fk < 0.85 ? vec3(0.17, 0.09, 0.04) : vec3(0.1, 0.11, 0.12));
        vec3 Nd = normalize(Ng + UP * (slat * 0.25 * (1.0 - smoothstep(0.01, 0.06, pv))));
        content = lit(leaf * (0.9 + 0.2 * nz.g), Nd, sunG, 0.8) + uKeyColor * (ggx(Nd, V, uKeyDir, 0.5, 0.04) * sunG * 0.4);
      }
      content = mix(content, reveal, mReveal);
      col = mix(col, content, mOpen * (1.0 - lodK));
      if (lodK > 0.0 && otype == 1) {
        // the same wall from afar: its windows as a darker, glossier tint
        float cover = clamp((2.0 * hw * oh) / (bw * sh), 0.0, 0.6) * (1.0 - blank);
        col = mix(col, mix(col, mix(irr * 0.1, mirror, F), cover), lodK);
      }
    } else if (lodK > 0.0 && windowed && otype == 0 && si > -0.5 && si < nst - 0.5) {
      float cover = clamp((ww * wh) / (bw * sh), 0.0, 0.6) * (1.0 - blank);
      vec3 R = reflect(-V, Ng);
      col = mix(col, mix(col, mix(col * 0.2, mirrored(R, seed), fresnelGlass(Ng, V)), cover), lodK);
    }
  }
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

/** What a building casts: its roof, drawn from above into the occluder map of the shadow field. */
export const BUILDING_OCC_VERT = /* glsl */ `
attribute vec4 aP;
attribute vec4 aQ;
uniform vec2 uTileOrigin;
uniform vec4 uQuant;
uniform vec3 uOcc;
uniform float uOccBase;
uniform float uShowInferred;
varying float vH;
void main() {
  float flags = floor(aQ.z / 256.0);
  if (uShowInferred < 0.5 && mod(floor(flags * 0.5), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 w = uTileOrigin + vec2(aP.x, aP.y) * uQuant.x - uQuant.y;
  vH = aP.z * uQuant.z + uQuant.w - uOccBase;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`;

export const BUILDING_OCC_FRAG = /* glsl */ `
varying float vH;
void main() {
  gl_FragColor = vec4(vH, 0.0, 0.0, 0.0);
}
`;

/**
 * The shadow a roof throws, for the same map: from each edge of the roof (terrain.worker.ts
 * picks them out) a sheet running away from the sun and falling at the sun's slope.
 */
export const BUILDING_SKIRT_VERT = /* glsl */ `
attribute vec4 aE0;          // one end of the edge: x, z, height (codes), 1 if the building is an inferred one
attribute vec4 aE1;          // the other
uniform vec2 uTileOrigin;
uniform vec4 uQuant;
uniform vec3 uOcc;
uniform float uOccBase;
uniform vec4 uOccSun;
uniform float uOccReach;
uniform float uShowInferred;
varying float vH;
void main() {
  if (uShowInferred < 0.5 && aE0.w > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 e = position.x < 0.5 ? aE0 : aE1;
  vec2 w = uTileOrigin + e.xy * uQuant.x - uQuant.y;
  float h = e.z * uQuant.z + uQuant.w - uOccBase;
  if (position.y > 0.5) {
    float d = clamp((h - uOccSun.w) / uOccSun.z, 0.0, uOccReach);
    w -= uOccSun.xy * d;
    h -= d * uOccSun.z;
  }
  vH = h;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`;
