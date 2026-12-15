import * as THREE from 'three';

/**
 * Uniforms shared by every material in the world (custom shaders reference these objects
 * directly; built-in three.js materials get them injected, see materials/patch.ts). Updating a
 * value here once per frame updates the whole scene, which is what keeps all pieces - terrain,
 * buildings, trees, water, hand-made landmarks - lit and fogged identically.
 */
export const G = {
  uTime: { value: 0 },
  /** unit vector towards the Sun (apparent position) */
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  /** unit vector towards whichever body currently provides the direct light */
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
  /** pre-exposed illuminance of the direct light at ground level (linear RGB) */
  uKeyColor: { value: new THREE.Vector3(1, 1, 1) },
  /** combined sky-view LUT (absolute azimuth) */
  uSkyLUT: { value: null as THREE.Texture | null },
  uSkyLutSize: { value: new THREE.Vector2(384, 128) },
  /** current exposure divided by the exposure baked into the LUT */
  uSkyScale: { value: 1 },
  uCameraHeightKm: { value: 0.002 },
  /** sea-level extinction, 1/m */
  uFogRayleigh: { value: new THREE.Vector3(5.8e-6, 13.6e-6, 33.1e-6) },
  uFogMie: { value: 2e-5 },
  /** current pre-exposure */
  uExposure: { value: 1 },
  /** hemispherical ambient: pre-exposed sky irradiance / pi (i.e. radiance of a white diffuse surface under the sky alone) */
  uAmbientSky: { value: new THREE.Vector3(0.2, 0.25, 0.35) },
  uAmbientGround: { value: new THREE.Vector3(0.05, 0.05, 0.04) },
  /** still-water level in metres above datum (tide) */
  uSeaLevel: { value: 0 },
  /** wind: xz direction * speed (m/s) */
  uWind: { value: new THREE.Vector2(4.6, -1.9) },
  /** 1 when the depth buffer is reversed (near = 1, far = 0) */
  uReversedDepth: { value: 0 },
  uCameraNear: { value: 0.3 },
  uCameraFar: { value: 60000 },
  /**
   * Earth curvature: everything drops by distance^2 * this (1 / (2 R), with R stretched by 1/0.86
   * for standard atmospheric refraction). It is what gives the sea a crisp horizon 5 km out at
   * eye level instead of fading into haze. Zero while rendering shadow maps.
   */
  uCurvature: { value: 6.75e-8 },
  /** the opaque scene behind transparent surfaces (colour, depth) and 1 / its size in pixels */
  uOpaqueColor: { value: null as THREE.Texture | null },
  uOpaqueDepth: { value: null as THREE.Texture | null },
  uInvResolution: { value: new THREE.Vector2(1, 1) },
  /** the share of shops with their lights on, 0..1 (town/Buildings.ts sets it; the light they spill on the pavement follows it) */
  uShopsLit: { value: 0 },
};

export type Globals = typeof G;
