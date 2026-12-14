import type * as THREE from 'three';

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  name: QualityName;
  /** cap on devicePixelRatio */
  pixelRatioMax: number;
  /** resolution multiplier on top of the pixel ratio (dynamic resolution moves inside [minScale, 1]) */
  minScale: number;
  msaa: 0 | 2 | 4;
  fxaa: boolean;
  bloom: boolean;
  /** number of shadow cascades (0 = no real-time shadows) */
  shadowCascades: 0 | 2 | 3 | 4;
  shadowMapSize: number;
  shadowDistance: number;
  /** quads per terrain node edge */
  terrainGrid: 32 | 64;
  /** multiplies the distance at which terrain nodes refine (never below 1: see terrain/Terrain.ts) */
  terrainDetail: number;
  /** finest terrain node level to request (node size = 32768 m / 2^level, split into terrainGrid quads) */
  terrainMaxLevel: number;
  viewDistance: number;
  /** edge length of material textures */
  textureSize: 512 | 1024 | 2048;
  anisotropy: number;
  /** vegetation density multiplier and draw distance multiplier */
  treeDensity: number;
  treeDistance: number;
  grassDensity: number;
  grassDistance: number;
  clouds: 'flat' | 'volumetric';
  cloudSteps: number;
  waterReflections: boolean;
  waterRefraction: boolean;
  ssao: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: 'low',
    pixelRatioMax: 1,
    minScale: 0.6,
    msaa: 0,
    fxaa: true,
    bloom: false,
    shadowCascades: 2,
    shadowMapSize: 1024,
    shadowDistance: 180,
    terrainGrid: 32,
    terrainDetail: 1.0,
    terrainMaxLevel: 8,
    viewDistance: 30000,
    textureSize: 512,
    anisotropy: 2,
    treeDensity: 0.45,
    treeDistance: 0.6,
    grassDensity: 0,
    grassDistance: 0,
    clouds: 'flat',
    cloudSteps: 0,
    waterReflections: false,
    waterRefraction: false,
    ssao: false,
  },
  medium: {
    name: 'medium',
    pixelRatioMax: 1.25,
    minScale: 0.7,
    msaa: 2,
    fxaa: false,
    bloom: true,
    shadowCascades: 3,
    shadowMapSize: 1536,
    shadowDistance: 350,
    terrainGrid: 64,
    terrainDetail: 1.0,
    terrainMaxLevel: 8,
    viewDistance: 40000,
    textureSize: 1024,
    anisotropy: 4,
    treeDensity: 0.7,
    treeDistance: 0.8,
    grassDensity: 0.5,
    grassDistance: 40,
    clouds: 'flat',
    cloudSteps: 0,
    waterReflections: true,
    waterRefraction: false,
    ssao: false,
  },
  high: {
    name: 'high',
    pixelRatioMax: 1.5,
    minScale: 0.75,
    msaa: 4,
    fxaa: false,
    bloom: true,
    shadowCascades: 3,
    shadowMapSize: 2048,
    shadowDistance: 600,
    terrainGrid: 64,
    terrainDetail: 1.5,
    terrainMaxLevel: 8,
    viewDistance: 60000,
    textureSize: 1024,
    anisotropy: 8,
    treeDensity: 1,
    treeDistance: 1,
    grassDensity: 1,
    grassDistance: 60,
    clouds: 'volumetric',
    cloudSteps: 40,
    waterReflections: true,
    waterRefraction: true,
    ssao: true,
  },
  ultra: {
    name: 'ultra',
    pixelRatioMax: 2,
    minScale: 0.85,
    msaa: 4,
    fxaa: false,
    bloom: true,
    shadowCascades: 4,
    shadowMapSize: 4096,
    shadowDistance: 1000,
    terrainGrid: 64,
    terrainDetail: 2.0,
    terrainMaxLevel: 8,
    viewDistance: 80000,
    textureSize: 2048,
    anisotropy: 16,
    treeDensity: 1.25,
    treeDistance: 1.4,
    grassDensity: 1.5,
    grassDistance: 90,
    clouds: 'volumetric',
    cloudSteps: 64,
    waterReflections: true,
    waterRefraction: true,
    ssao: true,
  },
};

export interface GpuInfo {
  renderer: string;
  vendor: string;
  maxTextureSize: number;
  tier: QualityName;
}

/**
 * Pick a starting tier from what the browser will tell us about the GPU. This is only the first
 * guess: the frame-time governor in App lowers the render scale, and suggests a lower tier, if
 * the machine cannot hold the target frame rate.
 */
export function detectGpu(renderer: THREE.WebGLRenderer): GpuInfo {
  const gl = renderer.getContext();
  let name = '';
  let vendor = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
    }
  } catch {
    /* ignore */
  }
  if (!name) name = String(gl.getParameter(gl.RENDERER) || '');
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const n = name.toLowerCase();
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;

  let tier: QualityName = 'medium';
  const software = /swiftshader|llvmpipe|software|basic render/.test(n);
  const discrete = /rtx|gtx 1[06-9]|gtx 9[78]|radeon rx|radeon pro|arc a[357]|quadro|geforce [2-5]0/.test(n);
  const apple = /apple m\d|apple gpu/.test(n);
  const appleHigh = /apple m\d+ (pro|max|ultra)/.test(n) || /apple m[3-9]/.test(n);
  const weakIntegrated = /intel.*(hd graphics|uhd graphics [56]|iris\(r\) graphics|iris graphics|gma)/.test(n) || /mali|adreno|powervr|videocore/.test(n);
  const midIntegrated = /iris.*xe|uhd graphics 7|radeon.*(vega|graphics)|intel.*arc|apple m[12]\b/.test(n);

  if (software) tier = 'low';
  else if (discrete || appleHigh) tier = 'high';
  else if (weakIntegrated) tier = 'low';
  else if (midIntegrated || apple) tier = 'medium';
  if (cores <= 2 || mem <= 2) tier = 'low';
  if (tier === 'high' && (cores <= 4 || mem <= 4)) tier = 'medium';
  return { renderer: name, vendor, maxTextureSize, tier };
}
