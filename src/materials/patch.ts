import * as THREE from 'three';
import { G } from '../core/globals';
import { AERIAL_PARS } from '../sky/aerial.glsl';

/**
 * Makes every built-in three.js material (MeshStandardMaterial etc. - which is what imported
 * glTF landmarks use) take part in the world's lighting model:
 *   - "fog" becomes physically based aerial perspective driven by the sky LUT,
 *   - emissive colours are interpreted in cd/m2 and follow the camera exposure,
 * and injects the shared uniforms. Call once before any material is compiled.
 */
let installed = false;

export function injectGlobals(shader: { uniforms: Record<string, THREE.IUniform> }): void {
  const u = shader.uniforms;
  u.uSkyLUT = G.uSkyLUT;
  u.uSkyLutSize = G.uSkyLutSize;
  u.uSkyScale = G.uSkyScale;
  u.uCameraHeightKm = G.uCameraHeightKm;
  u.uFogRayleigh = G.uFogRayleigh;
  u.uFogMie = G.uFogMie;
  u.uExposure = G.uExposure;
  u.uCurvature = G.uCurvature;
}

export function installMaterialPatches(): void {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as Record<string, string>;

  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAerialWorldPos;
#endif
`;
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vec4 aerialWP = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    aerialWP = batchingMatrix * aerialWP;
  #endif
  #ifdef USE_INSTANCING
    aerialWP = instanceMatrix * aerialWP;
  #endif
  vAerialWorldPos = ( modelMatrix * aerialWP ).xyz;
#endif
`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAerialWorldPos;
  ${AERIAL_PARS}
#endif
`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = applyAerial( gl_FragColor.rgb, vAerialWorldPos, cameraPosition );
#endif
`;

  // Earth curvature: drop every vertex by distance^2 / 2R, like the terrain and the sea do
  C.project_vertex = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
{
  vec3 curveUp = viewMatrix[1].xyz; // world up, in view space
  vec3 curveFlat = mvPosition.xyz - curveUp * dot( mvPosition.xyz, curveUp );
  mvPosition.xyz -= curveUp * ( dot( curveFlat, curveFlat ) * uCurvature );
}
gl_Position = projectionMatrix * mvPosition;
`;
  C.common = /* glsl */ `
uniform float uCurvature;
${C.common}
`;

  // emissive is authored in cd/m2 (a lit window is ~100, a street lantern several thousand)
  C.emissivemap_pars_fragment = /* glsl */ `
uniform float uExposure;
${C.emissivemap_pars_fragment}
`;
  C.emissivemap_fragment = /* glsl */ `
${C.emissivemap_fragment}
totalEmissiveRadiance *= uExposure / 128000.0;
`;

  // every material that does not define its own hook gets the shared uniforms
  (THREE.Material.prototype as unknown as { onBeforeCompile: (s: { uniforms: Record<string, THREE.IUniform> }) => void }).onBeforeCompile = function (shader) {
    injectGlobals(shader);
  };
}
