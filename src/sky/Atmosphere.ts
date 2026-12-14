import * as THREE from 'three';
import { makePass, FullscreenPass } from '../util/fullscreen';
import { MULTISCATTER_FRAG, SKYVIEW_FRAG, TRANSMITTANCE_FRAG } from './atmosphere.glsl';

const RG = 6360;
const RA = 6460;
const RAYLEIGH_H = 8.0;
const MIE_H = 1.2;

/**
 * Owns the atmosphere parameters and the three look-up textures. Everything that needs to know
 * what the air is doing (sky dome, aerial perspective, sun colour, water, clouds) shares
 * `uniforms` so that the whole picture stays consistent.
 */
export class Atmosphere {
  readonly uniforms = {
    uRayleighScat: { value: new THREE.Vector3(5.802e-3, 13.558e-3, 33.1e-3) },
    uMieScat: { value: 0.02 },
    uMieAbs: { value: 0.002 },
    uMieG: { value: 0.8 },
    uOzoneAbs: { value: new THREE.Vector3(0.65e-3, 1.881e-3, 0.085e-3) },
    uGroundAlbedo: { value: new THREE.Vector3(0.12, 0.14, 0.13) },
    uTransmittanceLUT: { value: null as THREE.Texture | null },
    uMultiScatterLUT: { value: null as THREE.Texture | null },
  };

  /** meteorological visibility in km (Koschmieder) - drives the haze */
  visibilityKm = 40;

  private transmittanceRT: THREE.WebGLRenderTarget;
  private multiScatterRT: THREE.WebGLRenderTarget;
  private transmittancePass: FullscreenPass;
  private multiScatterPass: FullscreenPass;
  private lutsDirty = true;

  constructor() {
    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    };
    this.transmittanceRT = new THREE.WebGLRenderTarget(256, 64, opts);
    this.multiScatterRT = new THREE.WebGLRenderTarget(32, 32, opts);
    this.uniforms.uTransmittanceLUT.value = this.transmittanceRT.texture;
    this.uniforms.uMultiScatterLUT.value = this.multiScatterRT.texture;

    this.transmittancePass = makePass(TRANSMITTANCE_FRAG, this.uniforms);
    this.multiScatterPass = makePass(MULTISCATTER_FRAG, this.uniforms);
    this.setVisibility(this.visibilityKm);
  }

  /** Full-screen pass that renders the combined sky-view LUT; `uniforms` must include this.uniforms. */
  createSkyViewPass(uniforms: Record<string, THREE.IUniform>): FullscreenPass {
    return makePass(SKYVIEW_FRAG, uniforms);
  }

  /**
   * Haze from meteorological visibility V: total extinction at 550 nm = 3.912 / V. What is left
   * after molecular scattering is attributed to maritime aerosol (single-scattering albedo 0.93).
   */
  setVisibility(km: number): void {
    this.visibilityKm = km;
    const total = 3.912 / km;
    const mie = Math.max(total - this.uniforms.uRayleighScat.value.y, 0.0015);
    this.uniforms.uMieScat.value = mie * 0.93;
    this.uniforms.uMieAbs.value = mie * 0.07;
    this.lutsDirty = true;
  }

  /** Re-render the transmittance and multiple-scattering LUTs if the medium changed. Returns true if it did. */
  updateLuts(renderer: THREE.WebGLRenderer): boolean {
    if (!this.lutsDirty) return false;
    this.transmittancePass.render(renderer, this.transmittanceRT);
    this.multiScatterPass.render(renderer, this.multiScatterRT);
    this.lutsDirty = false;
    return true;
  }

  /** Sea-level extinction coefficients in 1/m, for the aerial-perspective fog. */
  extinctionPerMetre(out: { rayleigh: THREE.Vector3; mie: number }): void {
    out.rayleigh.copy(this.uniforms.uRayleighScat.value).multiplyScalar(1e-3);
    out.mie = (this.uniforms.uMieScat.value + this.uniforms.uMieAbs.value) * 1e-3;
  }

  /**
   * CPU evaluation of the transmittance from a point at `heightKm` towards a body at the given
   * apparent elevation (radians). Used for the colour of direct sun / moon light.
   */
  transmittance(heightKm: number, elevation: number, out: THREE.Vector3): THREE.Vector3 {
    const r = RG + Math.max(heightKm, 0.0005);
    const mu = Math.sin(elevation);
    const muHorizon = -Math.sqrt(Math.max(0, 1 - (RG * RG) / (r * r)));
    // soft edge the size of the solar disc
    const vis = smoothstep(-0.0047, 0.0047, mu - muHorizon);
    if (vis <= 0) return out.set(0, 0, 0);
    const muC = Math.max(mu, muHorizon);
    const disc = r * r * (muC * muC - 1) + RA * RA;
    const tMax = Math.max(0, -r * muC + Math.sqrt(Math.max(disc, 0)));
    const ray = this.uniforms.uRayleighScat.value;
    const oz = this.uniforms.uOzoneAbs.value;
    const mieExt = this.uniforms.uMieScat.value + this.uniforms.uMieAbs.value;
    let odR = 0;
    let odM = 0;
    let odO = 0;
    const N = 96;
    // quadratic stepping: the dense, low part of the path is close to the viewer
    for (let i = 0; i < N; i++) {
      const f0 = i / N;
      const f1 = (i + 1) / N;
      const t0 = tMax * f0 * f0;
      const t1 = tMax * f1 * f1;
      const t = (t0 + t1) * 0.5;
      const dt = t1 - t0;
      const h = Math.max(Math.sqrt(r * r + t * t + 2 * r * t * muC) - RG, 0);
      odR += Math.exp(-h / RAYLEIGH_H) * dt;
      odM += Math.exp(-h / MIE_H) * dt;
      odO += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
    }
    return out.set(
      Math.exp(-(ray.x * odR + mieExt * odM + oz.x * odO)) * vis,
      Math.exp(-(ray.y * odR + mieExt * odM + oz.y * odO)) * vis,
      Math.exp(-(ray.z * odR + mieExt * odM + oz.z * odO)) * vis,
    );
  }

  dispose(): void {
    this.transmittanceRT.dispose();
    this.multiScatterRT.dispose();
    this.transmittancePass.dispose();
    this.multiScatterPass.dispose();
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
