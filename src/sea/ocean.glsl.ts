import { DEPTH_PARS } from '../core/depth.glsl';
import { AERIAL_PARS } from '../sky/aerial.glsl';

export const N_WAVES = 28;

/**
 * One wave cascade: a periodic patch of sea evaluated as a sum of sines.
 * Target 0: horizontal displacement (xz), elevation (y), Jacobian (a) - mip-mapped and read by
 * the vertex shader. Target 1: surface slope (xy), Jacobian (z) - read per pixel for the normal.
 */
export const CASCADE_FRAG = /* glsl */ `
#define N_WAVES ${N_WAVES}
uniform vec4 uWave[N_WAVES]; // kx, kz, amplitude, phase now
uniform float uPatch;
uniform float uChop;
varying vec2 vUv;
layout(location = 0) out highp vec4 oDisp;
layout(location = 1) out highp vec4 oGrad;

void main() {
  vec2 x = vUv * uPatch;
  float h = 0.0;
  vec2 D = vec2(0.0);
  vec2 sl = vec2(0.0);
  float dxx = 0.0;
  float dzz = 0.0;
  float dxz = 0.0;
  for (int i = 0; i < N_WAVES; i++) {
    vec4 w = uWave[i];
    float th = dot(w.xy, x) + w.w;
    float c = cos(th);
    float s = sin(th);
    vec2 kn = w.xy * inversesqrt(dot(w.xy, w.xy));
    h += w.z * c;
    D -= kn * (w.z * s);
    sl -= w.xy * (w.z * s);
    dxx -= kn.x * w.x * w.z * c;
    dzz -= kn.y * w.y * w.z * c;
    dxz -= kn.x * w.y * w.z * c;
  }
  float jxx = 1.0 + uChop * dxx;
  float jzz = 1.0 + uChop * dzz;
  float jxz = uChop * dxz;
  float J = jxx * jzz - jxz * jxz;
  oDisp = vec4(uChop * D.x, h, uChop * D.y, J);
  oGrad = vec4(sl / max(vec2(jxx, jzz), vec2(0.35)), J, h);
}
`;

const CASCADE_UNIFORMS = /* glsl */ `
uniform vec4 uCascInvL;  // 1 / patch length
uniform vec4 uCascTexel; // metres per texel
uniform vec4 uCascOffA;  // fract(camera.xz / L) of cascades 0 (xy) and 1 (zw): keeps UVs small and exact
uniform vec4 uCascOffB;  // cascades 2 and 3
uniform vec3 uCamW;      // camera position, world
uniform float uSeaLevel;
`;

/**
 * Sea surface vertex shader. The mesh is a polar grid centred under the viewer whose rings grow
 * exponentially to the horizon; each vertex is displaced by the cascades, filtered (by mip level)
 * down to what the grid can carry at that distance.
 */
export const OCEAN_VERT = /* glsl */ `
uniform sampler2D uDisp0;
uniform sampler2D uDisp1;
uniform sampler2D uDisp2;
uniform sampler2D uDisp3;
${CASCADE_UNIFORMS}
uniform vec4 uGrid;        // r0, K, max radius, radial step as a fraction of (r + r0)
uniform float uGridAng;    // angular step (rad)
uniform sampler2D uOverview;
uniform vec4 uOverviewMap; // world x0, z0, uv scale, uv bias
uniform float uShoal;      // water depth over which waves reach their open-sea height
uniform float uCurvature;

varying vec2 vBase; // undisplaced position relative to the camera (xz)
varying vec3 vRel;  // displaced position relative to the camera
varying float vAtt;

float lodFor(float cell, float texel) {
  return log2(max(2.0 * cell / texel, 1.0));
}

void main() {
  float r = min(uGrid.x * (pow(uGrid.y, position.z) - 1.0), uGrid.z);
  vec2 rel = position.xy * r;
  float cell = max(uGrid.w * (r + uGrid.x), r * uGridAng);
  float bed = texture2D(uOverview, (rel + uCamW.xz - uOverviewMap.xy) * uOverviewMap.z + uOverviewMap.w).r;
  float att = smoothstep(0.0, 1.0, (uSeaLevel - bed) / uShoal);
  vec3 d = textureLod(uDisp0, rel * uCascInvL.x + uCascOffA.xy, lodFor(cell, uCascTexel.x)).xyz;
  d += textureLod(uDisp1, rel * uCascInvL.y + uCascOffA.zw, lodFor(cell, uCascTexel.y)).xyz;
  d += textureLod(uDisp2, rel * uCascInvL.z + uCascOffB.xy, lodFor(cell, uCascTexel.z)).xyz;
  d += textureLod(uDisp3, rel * uCascInvL.w + uCascOffB.zw, lodFor(cell, uCascTexel.w)).xyz;
  d *= att;
  vec3 p = vec3(rel.x + d.x, uSeaLevel + d.y - uCamW.y, rel.y + d.z);
  p.y -= dot(p.xz, p.xz) * uCurvature;
  vBase = rel;
  vRel = p;
  vAtt = att;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
}
`;

/**
 * Sea surface fragment shader: Fresnel reflection of the sky (averaged over the waves too small
 * to see), sun glitter, and the water body itself - the sea bed seen through it, absorbed and
 * tinted with depth (turquoise over sand in the shallows, dark green-blue in deep water) - with
 * foam where waves break and along the shore.
 */
export const OCEAN_FRAG = /* glsl */ `
uniform sampler2D uGrad0;
uniform sampler2D uGrad1;
uniform sampler2D uGrad2;
uniform sampler2D uGrad3;
${CASCADE_UNIFORMS}
uniform vec4 uCascMss;     // mean square slope carried by each cascade
uniform float uAniso;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform sampler2D uOpaqueColor;
uniform sampler2D uOpaqueDepth;
uniform vec2 uInvResolution;
uniform vec3 uAbsorb;      // diffuse attenuation of the water, 1/m
uniform vec3 uScatter;     // reflectance of optically deep water
uniform float uHs;         // significant wave height (m)
uniform float uFoamJ;      // Jacobian below which crests break
uniform sampler2D uNoise;
uniform vec4 uNoiseOff;
uniform float uTime;
uniform vec2 uWind;
${DEPTH_PARS}
${AERIAL_PARS}

varying vec2 vBase;
varying vec3 vRel;
varying float vAtt;

const float PI = 3.14159265358979;

// mean Fresnel reflectance of a rough sea (Bruneton et al. 2010)
float meanFresnel(float cosV, float sigma) {
  return pow(1.0 - cosV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
}

void main() {
  float dist = length(vRel);
  vec3 V = -vRel / dist;

  vec4 g0 = texture2D(uGrad0, vBase * uCascInvL.x + uCascOffA.xy);
  vec4 g1 = texture2D(uGrad1, vBase * uCascInvL.y + uCascOffA.zw);
  vec4 g2 = texture2D(uGrad2, vBase * uCascInvL.z + uCascOffB.xy);
  vec4 g3 = texture2D(uGrad3, vBase * uCascInvL.w + uCascOffB.zw);
  vec2 slope = (g0.xy + g1.xy + g2.xy + g3.xy) * vAtt;
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  // slope variance of the waves the texture filter has averaged away at this distance
  vec2 fx = dFdx(vBase);
  vec2 fy = dFdy(vBase);
  float major = sqrt(max(dot(fx, fx), dot(fy, fy)));
  float minor = sqrt(min(dot(fx, fx), dot(fy, fy)));
  float foot = max(major / uAniso, minor);
  vec4 lost = smoothstep(vec4(1.0), vec4(6.0), log2(max(vec4(foot) / uCascTexel, vec4(1.0))));
  float mssU = dot(uCascMss, lost) * vAtt * vAtt + 0.0004;
  float sigma = sqrt(mssU);

  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * meanFresnel(ndv, sigma);

  // sky reflection; unresolved waves tilt the mirror towards the viewer, lifting the reflection off the horizon
  vec3 R = reflect(-V, N);
  float lift = 1.6 * sigma * (1.0 - V.y) * (1.0 - V.y);
  R = normalize(vec3(R.x, max(R.y, 0.0) + lift, R.z));
  vec3 sky = skyViewRadiance(R);

  // glitter path of the Sun (or Moon)
  vec3 H = normalize(V + uKeyDir);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float a2 = max(2.0 * mssU, 3.0e-4);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float Fh = 0.02 + 0.98 * pow(1.0 - vdh, 5.0);
  vec3 glint = min(uKeyColor * (D * Fh * 0.25 / max(ndv, 0.1)), vec3(48.0)) * step(0.0, uKeyDir.y);

  // what lies under the surface
  vec2 suv = gl_FragCoord.xy * uInvResolution;
  float zw = viewDistance(gl_FragCoord.z);
  float zs0 = viewDistance(texture2D(uOpaqueDepth, suv).r);
  float thick0 = max(zs0 - zw, 0.0);
  vec2 ruv = suv + N.xz * (0.045 * min(thick0, 3.0) / max(zw, 1.0)) * vec2(uInvResolution.y / uInvResolution.x, 1.0);
  float zs = viewDistance(texture2D(uOpaqueDepth, ruv).r);
  if (zs < zw) {
    ruv = suv;
    zs = zs0;
  }
  vec3 bed = texture2D(uOpaqueColor, ruv).rgb;
  float ratio = max(zs / zw - 1.0, 0.0);
  float ray = dist * ratio;                 // path through the water along the view ray
  float dv = max(-vRel.y, 0.0) * ratio;     // depth of the sea bed below the surface (camera above water)
  float dv0 = max(-vRel.y, 0.0) * max(zs0 / zw - 1.0, 0.0);
  float sunPath = dv / max(uKeyDir.y, 0.25);
  vec3 T = exp(-uAbsorb * (ray + sunPath));
  vec3 Ed = uKeyColor * max(uKeyDir.y, 0.0) + uAmbientSky * PI;
  vec3 body = bed * T * 0.82 + uScatter * Ed * (1.0 / PI) * (1.0 - T);

  vec3 col = body * (1.0 - F) + sky * F + glint;

  // foam: breaking crests offshore, surf and a lace edge along the shore
  vec2 nu = vBase + uWind * uTime * 0.035;
  float n1 = texture2D(uNoise, nu / 9.3 + uNoiseOff.xy).b;
  float n2 = texture2D(uNoise, nu / 2.1 + uNoiseOff.zw).r;
  float crest = smoothstep(uFoamJ, uFoamJ - 0.3, min(g0.z, g1.z)) * vAtt;
  float surf = 1.0 - smoothstep(0.0, 0.25 + 1.1 * uHs, dv0);
  float lace = 1.0 - smoothstep(0.0, 0.1, dv0);
  float foam = clamp(crest * (0.4 + n1) + surf * smoothstep(0.62 - 0.4 * surf, 0.95 - 0.4 * surf, n1 * 0.6 + n2 * 0.55) + lace * (0.35 + 0.65 * n2), 0.0, 1.0);
  vec3 foamCol = 0.82 * (uKeyColor * (max(uKeyDir.y, 0.0) / PI) + uAmbientSky);
  col = mix(col, foamCol, foam);

  // the water thins out to nothing at its edge
  float edge = smoothstep(0.0, 0.05, dv0);
  col = mix(texture2D(uOpaqueColor, suv).rgb, col, edge);

  col = applyAerial(col, vRel + vec3(0.0, uCamW.y, 0.0), vec3(0.0, uCamW.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;
