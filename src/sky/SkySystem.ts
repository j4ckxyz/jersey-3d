import * as THREE from 'three';
import { Atmosphere } from './Atmosphere';
import { G } from '../core/globals';
import { equatorialToWorld, moonPosition, sunPosition, type CelestialPos, type MoonPos } from './astro';
import { JERSEY_LAT, JERSEY_LON } from '../geo/projection';
import { ATMOSPHERE_COMMON } from './atmosphere.glsl';
import { AERIAL_PARS } from './aerial.glsl';
import { makePass, type FullscreenPass } from '../util/fullscreen';

/** Solar illuminance above the atmosphere in engine units. 1 engine unit == LUX_PER_UNIT lux. */
export const E0 = 1.0;
export const LUX_PER_UNIT = 128000;
const SUN_RADIUS = 0.004654;
const MOON_FULL_RATIO = 2.6e-6;
/** luminance of the moonless night sky (airglow, zodiacal light, unresolved stars), cd/m2 */
const NIGHT_SKY_CDM2 = 2.2e-4;

const SKY_W = 384;
const SKY_H = 128;

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
uniform float uReversedDepth;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position * 1000.0 + cameraPosition, 1.0);
  // pin to the far plane so the sky only shades pixels nothing else covered
  p.z = uReversedDepth > 0.5 ? 0.0 : p.w;
  gl_Position = p;
}
`;

const SKY_SHARED = /* glsl */ `
${ATMOSPHERE_COMMON}
uniform sampler2D uTransmittanceLUT;
${AERIAL_PARS}
vec3 skyTransmittanceToSpace(vec3 dir) {
  float r = AT_RG + max(uCameraHeightKm, 0.0005);
  float muHorizon = -atSafeSqrt(1.0 - (AT_RG * AT_RG) / (r * r));
  float vis = smoothstep(-0.002, 0.004, dir.y - muHorizon);
  if (vis <= 0.0) return vec3(0.0);
  return texture2D(uTransmittanceLUT, atTransmittanceUv(r, max(dir.y, muHorizon))).rgb * vis;
}
`;

const DOME_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
${SKY_SHARED}
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunDiscL;     // pre-exposed radiance at the centre of the solar disc, above the atmosphere
uniform vec3 uMoonL;        // pre-exposed radiance of a fully lit lunar surface element facing the sun
uniform float uMoonRadius;
uniform mat3 uWorldToEquatorial;
uniform float uStarScale;   // pre-exposed illuminance of a magnitude 0 star
uniform float uTime;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// Procedural star field in the equatorial frame (replaced by the real catalogue when loaded).
vec3 stars(vec3 d, float pixelAngle) {
  vec3 ad = abs(d);
  float m = max(ad.x, max(ad.y, ad.z));
  vec3 q = d / m;                       // point on the unit cube
  const float N = 56.0;
  vec3 cell = floor(q * N);
  vec3 acc = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
    vec3 c = cell + vec3(float(i), float(j), float(k));
    vec3 h = hash33(c);
    float pick = hash13(c + 7.7);
    if (pick > 0.035) continue;
    vec3 sp = normalize((c + h) / N);
    float a = length(d - sp);
    float mag = 6.3 + log(max(hash13(c + 3.1), 1e-4)) / log(10.0) / 0.5 * 0.9;   // cumulative counts ~ 10^(0.5 m)
    float e = pow(10.0, -0.4 * mag);
    float rad = max(pixelAngle * 1.1, 3.5e-4);
    float disc = exp(-(a * a) / (rad * rad));
    float temp = hash13(c + 1.3);
    vec3 tint = mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.82, 1.0), temp);
    float twinkle = 1.0 + 0.25 * sin(uTime * (6.0 + 9.0 * h.x) + h.y * 40.0) * (1.0 - smoothstep(0.1, 0.6, sp.z));
    acc += tint * e * disc * twinkle / (3.14159 * rad * rad);
  }
  return acc;
}

float moonAlbedo(vec3 n) {
  // broad dark maria + a little mottling; n is in a moon-fixed frame
  float f = 0.0;
  vec3 p = n * 2.3;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    vec3 ip = floor(p); vec3 fp = fract(p); fp = fp * fp * (3.0 - 2.0 * fp);
    float n000 = hash13(ip), n100 = hash13(ip + vec3(1,0,0)), n010 = hash13(ip + vec3(0,1,0)), n110 = hash13(ip + vec3(1,1,0));
    float n001 = hash13(ip + vec3(0,0,1)), n101 = hash13(ip + vec3(1,0,1)), n011 = hash13(ip + vec3(0,1,1)), n111 = hash13(ip + vec3(1,1,1));
    f += a * mix(mix(mix(n000, n100, fp.x), mix(n010, n110, fp.x), fp.y), mix(mix(n001, n101, fp.x), mix(n011, n111, fp.x), fp.y), fp.z);
    p *= 2.03; a *= 0.5;
  }
  return mix(0.07, 0.16, smoothstep(0.38, 0.62, f));
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 col = skyViewRadiance(dir);
  vec3 T = skyTransmittanceToSpace(dir);
  float pixelAngle = length(fwidth(dir));

  // stars
  if (uStarScale > 0.0 && dir.y > -0.02) {
    col += stars(uWorldToEquatorial * dir, pixelAngle) * uStarScale * T;
  }

  // moon: a sphere lit by the sun, so phase and orientation come out right by construction
  float am = length(dir - uMoonDir);
  if (am < uMoonRadius * 1.5) {
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mu = cross(uMoonDir, mr);
    vec2 o = vec2(dot(dir, mr), dot(dir, mu)) / uMoonRadius;
    float rr = dot(o, o);
    float edge = 1.0 - smoothstep(1.0 - 2.0 * pixelAngle / uMoonRadius, 1.0, sqrt(rr));
    if (edge > 0.0) {
      vec3 n = normalize(o.x * mr + o.y * mu - sqrt(max(1.0 - rr, 0.0)) * uMoonDir);
      float ndl = max(dot(n, uSunDir), 0.0);
      // lunar surface is strongly back-scattering: flatter than Lambert
      float lit = pow(ndl, 0.6);
      vec3 mfix = vec3(o.x, o.y, sqrt(max(1.0 - rr, 0.0)));
      vec3 moonCol = uMoonL * moonAlbedo(mfix) / 0.12 * lit + uMoonL * 0.0006;   // + earthshine
      col = mix(col, col * 0.0 + moonCol * T + skyViewRadiance(dir), edge);
    }
  }

  // sun disc with limb darkening
  float as = length(dir - uSunDir);
  if (as < SUN_R * 1.5) {
    float disc = 1.0 - smoothstep(SUN_R - pixelAngle, SUN_R + pixelAngle, as);
    float muS = sqrt(max(1.0 - (as * as) / (SUN_R * SUN_R), 0.0));
    vec3 limb = pow(vec3(max(muS, 0.02)), vec3(0.397, 0.503, 0.652));
    col += min(uSunDiscL * limb * T, vec3(6.0e4)) * disc;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Equirectangular environment (sky above, lit ground below) for image-based lighting. */
const ENV_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${SKY_SHARED}
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uEnvGroundAlbedo;

vec3 skyIrradianceUp() {
  // cosine-weighted estimate of the sky irradiance on a horizontal surface, divided by pi
  vec3 acc = vec3(0.0);
  const int NA = 8;
  const int NE = 4;
  for (int i = 0; i < NA; i++) for (int j = 0; j < NE; j++) {
    float u = (float(j) + 0.5) / float(NE);
    float sinT = sqrt(u);           // cosine-weighted
    float cosT = sqrt(1.0 - u);
    float phi = 6.2831853 * (float(i) + 0.5) / float(NA);
    acc += skyViewRadiance(vec3(sinT * cos(phi), cosT, sinT * sin(phi)));
  }
  return acc / float(NA * NE);
}

void main() {
  float phi = (vUv.x - 0.5) * 6.283185307179586;
  float theta = (vUv.y - 0.5) * 3.141592653589793;
  float ct = cos(theta);
  vec3 dir = vec3(cos(phi) * ct, sin(theta), sin(phi) * ct);
  vec3 sky = skyViewRadiance(vec3(dir.x, max(dir.y, 0.0), dir.z));
  vec3 ground = uEnvGroundAlbedo * (uKeyColor * max(uKeyDir.y, 0.0) * 0.75 / 3.14159265 + skyIrradianceUp());
  float g = smoothstep(0.02, -0.06, dir.y);
  gl_FragColor = vec4(mix(sky, ground, g), 1.0);
}
`;

/** Ambient cube (6 texels): irradiance / pi for the six axis directions, from the equirect environment. */
const AMBIENT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uEnv;
vec3 envLookup(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494309189535 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.3183098861837907 + 0.5);
  return texture2D(uEnv, uv).rgb;
}
void main() {
  int face = int(floor(vUv.x * 6.0));
  vec3 n = face == 0 ? vec3(1,0,0) : face == 1 ? vec3(-1,0,0) : face == 2 ? vec3(0,1,0) : face == 3 ? vec3(0,-1,0) : face == 4 ? vec3(0,0,1) : vec3(0,0,-1);
  vec3 t = abs(n.y) > 0.5 ? vec3(1,0,0) : vec3(0,1,0);
  vec3 b = normalize(cross(n, t));
  t = cross(b, n);
  vec3 acc = vec3(0.0);
  const int NA = 12;
  const int NE = 6;
  for (int i = 0; i < NA; i++) for (int j = 0; j < NE; j++) {
    float u = (float(j) + 0.5) / float(NE);
    float sinT = sqrt(u);
    float cosT = sqrt(1.0 - u);
    float phi = 6.2831853 * (float(i) + 0.5) / float(NA);
    acc += envLookup(normalize(t * (sinT * cos(phi)) + b * (sinT * sin(phi)) + n * cosT));
  }
  gl_FragColor = vec4(acc / float(NA * NE), 1.0);
}
`;

export interface SkyState {
  sun: CelestialPos;
  moon: MoonPos;
  /** un-exposed direct illuminance at the camera (engine units) */
  sunE: THREE.Vector3;
  moonE: THREE.Vector3;
  keyIsSun: boolean;
}

export class SkySystem {
  readonly atmosphere = new Atmosphere();
  readonly dome: THREE.Mesh;
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly moonDir = new THREE.Vector3(0, -1, 0);
  readonly state: SkyState;
  /** ambient cube, un-exposed x exposure (i.e. ready to use), order +x -x +y -y +z -z */
  readonly ambientCube = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0.1, 0.1, 0.1));
  envTexture: THREE.Texture | null = null;
  /** what the street lamps around the viewer throw on the ground when they are lit, lux (town/StreetLights.ts) */
  lampLux = 0;
  /** exposure the environment map / ambient cube were captured with */
  envExposure = 1;
  onEnvironmentChanged: (() => void) | null = null;

  private skyRT: THREE.WebGLRenderTarget;
  private envRT: THREE.WebGLRenderTarget;
  private ambientRT: THREE.WebGLRenderTarget;
  private pmrem: THREE.PMREMGenerator | null = null;
  private pmremRT: THREE.WebGLRenderTarget | null = null;
  private skyPass: FullscreenPass;
  private envPass: FullscreenPass;
  private ambientPass: FullscreenPass;
  private skyUniforms: Record<string, THREE.IUniform>;
  private domeUniforms: Record<string, THREE.IUniform>;
  private envUniforms: Record<string, THREE.IUniform>;
  private lutExposure = 1;
  private last = { sunAlt: 99, sunAz: 99, moonAlt: 99, moonAz: 99, h: -1 };
  private envDirty = true;
  private lastEnvTime = -1e9;
  private ambientBuf = new Uint16Array(6 * 4);
  private ambientRaw = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0.1, 0.1, 0.1));
  private ambientPending = false;
  private ambientVersion = 0;
  private ambientCaptureExposure = 1;
  /** true once the first ambient-cube read-back has arrived */
  ambientReady = false;
  private tmp = new THREE.Vector3();
  private starMat = new THREE.Matrix3();

  constructor() {
    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    };
    this.skyRT = new THREE.WebGLRenderTarget(SKY_W, SKY_H, rtOpts);
    this.envRT = new THREE.WebGLRenderTarget(256, 128, { ...rtOpts, colorSpace: THREE.LinearSRGBColorSpace });
    this.envRT.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.ambientRT = new THREE.WebGLRenderTarget(6, 1, { ...rtOpts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.ClampToEdgeWrapping });
    G.uSkyLUT.value = this.skyRT.texture;
    G.uSkyLutSize.value.set(SKY_W, SKY_H);

    const at = this.atmosphere.uniforms;
    this.skyUniforms = {
      ...at,
      uCameraHeight: { value: 0.002 },
      uSunDir: { value: this.sunDir },
      uMoonDir: { value: this.moonDir },
      uSunE: { value: new THREE.Vector3() },
      uMoonE: { value: new THREE.Vector3() },
      uNightGlow: { value: new THREE.Vector3() },
      uSkyLutSize: { value: new THREE.Vector2(SKY_W, SKY_H) },
    };
    // the sky-view pass is built from the atmosphere module's shader
    this.skyPass = this.atmosphere.createSkyViewPass(this.skyUniforms);

    const shared = {
      ...at,
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
    };
    this.domeUniforms = {
      ...shared,
      uSunDir: { value: this.sunDir },
      uMoonDir: { value: this.moonDir },
      uSunDiscL: { value: new THREE.Vector3() },
      uMoonL: { value: new THREE.Vector3() },
      uMoonRadius: { value: 0.0045 },
      uWorldToEquatorial: { value: new THREE.Matrix3() },
      uStarScale: { value: 0 },
      uTime: G.uTime,
      uReversedDepth: G.uReversedDepth,
    };
    const domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      uniforms: this.domeUniforms,
      defines: { SUN_R: SUN_RADIUS.toFixed(6) },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 900; // after opaque geometry: early-z rejects hidden sky
    this.dome.name = 'sky-dome';

    this.envUniforms = {
      ...shared,
      uKeyDir: G.uKeyDir,
      uKeyColor: G.uKeyColor,
      uEnvGroundAlbedo: { value: new THREE.Vector3(0.09, 0.11, 0.07) },
    };
    this.envPass = makePass(ENV_FRAG, this.envUniforms);
    this.ambientPass = makePass(AMBIENT_FRAG, { uEnv: { value: this.envRT.texture } });

    const sun = sunPosition(Date.now(), JERSEY_LAT, JERSEY_LON);
    const moon = moonPosition(Date.now(), JERSEY_LAT, JERSEY_LON);
    this.state = { sun, moon, sunE: new THREE.Vector3(), moonE: new THREE.Vector3(), keyIsSun: true };
  }

  /** Analytic first guess for the exposure so a time jump does not need seconds of adaptation. */
  guessExposure(): number {
    const s = this.state;
    const sunH = Math.max(Math.sin(s.sun.apparentAltitude), 0);
    const lum = (c: THREE.Vector3) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
    // direct + a twilight-aware sky term (horizontal illuminance in engine units)
    const alt = s.sun.altitude * (180 / Math.PI);
    const skyDay = 0.13 * Math.min(1, Math.max(0, (alt + 2) / 12)) + 0.02;
    const twilight = Math.pow(10, Math.min(0, (alt + 0.5) * 0.42)); // ~ -1 decade per 2.4 deg below the horizon
    const eSky = Math.max(skyDay * twilight, (NIGHT_SKY_CDM2 * Math.PI) / LUX_PER_UNIT);
    const eLamps = (this.lampLux * lampsOn(s.sun.altitude)) / LUX_PER_UNIT;
    const e = lum(s.sunE) * sunH + eSky + lum(s.moonE) * Math.max(Math.sin(s.moon.apparentAltitude), 0) + eLamps;
    const sceneLum = (0.16 * e) / Math.PI; // average albedo
    const absCd = sceneLum * LUX_PER_UNIT;
    return exposureKey(absCd) / Math.max(sceneLum, 1e-12);
  }

  update(renderer: THREE.WebGLRenderer, camera: THREE.Camera, unixMs: number, exposure: number, nowSec: number): void {
    const sun = sunPosition(unixMs, JERSEY_LAT, JERSEY_LON);
    const moon = moonPosition(unixMs, JERSEY_LAT, JERSEY_LON);
    const st = this.state;
    st.sun = sun;
    st.moon = moon;
    this.sunDir.set(sun.dir[0], sun.dir[1], sun.dir[2]);
    this.moonDir.set(moon.dir[0], moon.dir[1], moon.dir[2]);
    G.uSunDir.value.copy(this.sunDir);
    G.uMoonDir.value.copy(this.moonDir);

    const hKm = Math.max(camera.position.y, 1) / 1000;
    G.uCameraHeightKm.value = hKm;
    const lutsChanged = this.atmosphere.updateLuts(renderer);
    const ext = { rayleigh: G.uFogRayleigh.value, mie: 0 };
    this.atmosphere.extinctionPerMetre(ext);
    G.uFogMie.value = ext.mie;

    // direct light
    this.atmosphere.transmittance(hKm, sun.apparentAltitude, st.sunE).multiplyScalar(E0);
    const alphaDeg = Math.abs(moon.phaseAngle) * (180 / Math.PI);
    const moonPhase = Math.pow(10, -0.4 * (0.026 * alphaDeg + 4e-9 * Math.pow(alphaDeg, 4)));
    const moonE0 = E0 * MOON_FULL_RATIO * moonPhase;
    this.atmosphere.transmittance(hKm, moon.apparentAltitude, st.moonE).multiplyScalar(moonE0);
    const lum = (c: THREE.Vector3) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
    st.keyIsSun = lum(st.sunE) * Math.max(sun.dir[1], 0.02) >= lum(st.moonE) * Math.max(moon.dir[1], 0.02);
    const keyE = st.keyIsSun ? st.sunE : st.moonE;
    G.uKeyDir.value.copy(st.keyIsSun ? this.sunDir : this.moonDir);
    // moonlight is perceived blue-ish (Purkinje shift is applied in the grade; keep the light neutral here)
    G.uKeyColor.value.copy(keyE).multiplyScalar(exposure);
    G.uExposure.value = exposure;

    // sky-view LUT
    const sunNear = Math.abs(sun.apparentAltitude) < 0.2 ? 0.0004 : 0.0015;
    const ratio = exposure / this.lutExposure;
    const need =
      lutsChanged ||
      Math.abs(sun.apparentAltitude - this.last.sunAlt) > sunNear ||
      Math.abs(sun.azimuth - this.last.sunAz) > 0.003 ||
      Math.abs(moon.apparentAltitude - this.last.moonAlt) > 0.004 ||
      Math.abs(moon.azimuth - this.last.moonAz) > 0.006 ||
      Math.abs(hKm - this.last.h) > Math.max(0.002, this.last.h * 0.08) ||
      ratio > 1.6 ||
      ratio < 0.6;
    if (need) {
      this.lutExposure = exposure;
      const u = this.skyUniforms;
      u.uCameraHeight.value = hKm;
      const sunOn = sun.altitude > -19 * (Math.PI / 180);
      const moonOn = moon.altitude > -3 * (Math.PI / 180) && moonE0 > 0;
      (u.uSunE.value as THREE.Vector3).setScalar(sunOn ? E0 * exposure : 0);
      (u.uMoonE.value as THREE.Vector3).setScalar(moonOn ? moonE0 * exposure : 0);
      const glow = (NIGHT_SKY_CDM2 / LUX_PER_UNIT) * exposure;
      (u.uNightGlow.value as THREE.Vector3).set(glow * 0.85, glow * 0.95, glow * 1.25);
      this.skyPass.render(renderer, this.skyRT);
      this.last = { sunAlt: sun.apparentAltitude, sunAz: sun.azimuth, moonAlt: moon.apparentAltitude, moonAz: moon.azimuth, h: hKm };
      this.envDirty = true;
    }
    G.uSkyScale.value = exposure / this.lutExposure;

    // dome
    const d = this.domeUniforms;
    const discL = (E0 * exposure) / (Math.PI * SUN_RADIUS * SUN_RADIUS * 0.82);
    (d.uSunDiscL.value as THREE.Vector3).setScalar(discL);
    (d.uMoonL.value as THREE.Vector3).setScalar(((E0 * 0.12) / Math.PI) * exposure);
    d.uMoonRadius.value = moon.angularRadius;
    this.starMat.fromArray(equatorialToWorld(unixMs, JERSEY_LAT, JERSEY_LON)).transpose();
    (d.uWorldToEquatorial.value as THREE.Matrix3).copy(this.starMat);
    // a magnitude 0 star gives about 2.5e-6 lux
    const starE = (2.5e-6 / LUX_PER_UNIT) * exposure;
    d.uStarScale.value = starE > 2e-7 ? starE : 0;

    // environment for image based lighting: refresh at most a few times a second
    if (this.envDirty && nowSec - this.lastEnvTime > 0.2) {
      this.updateEnvironment(renderer, exposure);
      this.lastEnvTime = nowSec;
      this.envDirty = false;
    }
    // keep the ambient cube in step with exposure changes between captures
    const k = exposure / this.envExposure;
    for (let i = 0; i < 6; i++) this.ambientCube[i].copy(this.ambientRaw[i]).multiplyScalar(k);
    // the light of the sky on a surface facing up, and of the lit ground on one facing down (both / pi)
    G.uAmbientSky.value.copy(this.ambientCube[2]);
    G.uAmbientGround.value.copy(this.ambientCube[3]);
  }

  private updateEnvironment(renderer: THREE.WebGLRenderer, exposure: number): void {
    this.envPass.render(renderer, this.envRT);
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer);
    const prevTarget = renderer.getRenderTarget();
    const out = this.pmrem.fromEquirectangular(this.envRT.texture, this.pmremRT ?? undefined);
    renderer.setRenderTarget(prevTarget);
    this.pmremRT = out;
    this.envTexture = out.texture;
    this.envExposure = exposure;
    this.ambientPass.render(renderer, this.ambientRT);
    this.ambientVersion++;
    this.ambientCaptureExposure = exposure;
    this.readAmbient(renderer);
    this.onEnvironmentChanged?.();
  }

  /** Debug: read sky radiance (un-exposed engine units) for a set of [elevationDeg, azimuthDeg] directions. */
  debugSky(renderer: THREE.WebGLRenderer, dirs: [number, number][]): number[][] {
    const buf = new Uint16Array(SKY_W * SKY_H * 4);
    renderer.readRenderTargetPixels(this.skyRT, 0, 0, SKY_W, SKY_H, buf);
    const hKm = G.uCameraHeightKm.value;
    const dip = Math.acos(Math.min(1, 6360 / (6360 + Math.max(hKm, 0.0005))));
    return dirs.map(([el, az]) => {
      const rel = (el * Math.PI) / 180 + dip;
      const v = 0.5 + 0.5 * Math.sign(rel) * Math.sqrt(Math.min(Math.abs(rel) / (Math.PI / 2), 1));
      const x = Math.min(SKY_W - 1, Math.max(0, Math.round((((az % 360) + 360) % 360) / 360 * SKY_W - 0.5)));
      const y = Math.min(SKY_H - 1, Math.max(0, Math.round(v * SKY_H - 0.5)));
      const i = (y * SKY_W + x) * 4;
      return [0, 1, 2].map((c) => THREE.DataUtils.fromHalfFloat(buf[i + c]) / this.lutExposure);
    });
  }

  private readAmbient(renderer: THREE.WebGLRenderer): void {
    if (this.ambientPending) return;
    this.ambientPending = true;
    const version = this.ambientVersion;
    const captured = this.ambientCaptureExposure;
    renderer
      .readRenderTargetPixelsAsync(this.ambientRT, 0, 0, 6, 1, this.ambientBuf)
      .then(() => {
        for (let i = 0; i < 6; i++) {
          const r = THREE.DataUtils.fromHalfFloat(this.ambientBuf[i * 4]);
          const g = THREE.DataUtils.fromHalfFloat(this.ambientBuf[i * 4 + 1]);
          const b = THREE.DataUtils.fromHalfFloat(this.ambientBuf[i * 4 + 2]);
          // captured with `captured` exposure; store relative to the environment's exposure
          this.ambientRaw[i].set(r, g, b).multiplyScalar(this.envExposure / captured);
        }
        this.ambientReady = true;
      })
      .catch(() => {
        /* keep the previous values */
      })
      .finally(() => {
        this.ambientPending = false;
        if (version !== this.ambientVersion) this.readAmbient(renderer);
      });
  }

  dispose(): void {
    this.skyRT.dispose();
    this.envRT.dispose();
    this.ambientRT.dispose();
    this.pmremRT?.dispose();
    this.pmrem?.dispose();
    this.atmosphere.dispose();
  }
}

/**
 * Street lamps and the other lights that a photocell works: 0 off .. 1 on. They come on some
 * twenty minutes after sunset and go off as long before sunrise.
 */
export function lampsOn(sunAltitudeRad: number): number {
  const d = (sunAltitudeRad * 180) / Math.PI;
  const t = Math.min(1, Math.max(0, (-1.6 - d) / 1.2)); // off above -1.6 deg, full below -2.8 deg
  return t * t * (3 - 2 * t);
}

/** Target log-average scene value (after pre-exposure) as a function of absolute luminance in cd/m2. */
export function exposureKey(absCdM2: number): number {
  const l = Math.log10(Math.max(absCdM2, 1e-6));
  // Night scenes are rendered darker than day scenes, as the eye sees them and a sensible
  // photographer takes them: a street under its lamps (about 1 cd/m2) two stops under daylight,
  // a moonlit field (0.01) nearly four.
  const pts = [-3, 0.014, -1, 0.03, 0, 0.05, 1, 0.09, 2.5, 0.2];
  if (l <= pts[0]) return pts[1];
  for (let i = 2; i < pts.length; i += 2) {
    if (l <= pts[i]) {
      const f = (l - pts[i - 2]) / (pts[i] - pts[i - 2]);
      return Math.exp(Math.log(pts[i - 1]) + (Math.log(pts[i + 1]) - Math.log(pts[i - 1])) * f);
    }
  }
  return pts[pts.length - 1];
}
