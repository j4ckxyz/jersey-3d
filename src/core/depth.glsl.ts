/** Scene depth buffer value -> distance along the view axis (m). Handles reversed and standard depth. */
export const DEPTH_PARS = /* glsl */ `
#ifndef DEPTH_PARS
#define DEPTH_PARS
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uReversedDepth;
float viewDistance(float depth) {
  if (uReversedDepth > 0.5) return uCameraFar * uCameraNear / (depth * (uCameraFar - uCameraNear) + uCameraNear);
  float ndc = depth * 2.0 - 1.0;
  return 2.0 * uCameraNear * uCameraFar / (uCameraFar + uCameraNear - ndc * (uCameraFar - uCameraNear));
}
#endif
`;
