import * as THREE from 'three';
import { LAYER_SEE_THROUGH, type App, type WorldModule } from '../core/App';
import { G } from '../core/globals';
import type { Quality } from '../core/quality';
import { ROOT_SIZE, WORLD_X0, WORLD_Z0 } from '../terrain/TerrainData';
import { FS_VERT } from '../util/fullscreen';
import { noiseTexture } from '../util/noise';
import { CASCADE_FRAG, N_WAVES, OCEAN_FRAG, OCEAN_VERT } from './ocean.glsl';
import { tideHeight } from './tide';
import { buildSeaState, type SeaState } from './waves';


const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));

interface CascadeGpu {
  rt: THREE.WebGLRenderTarget;
  mesh: THREE.Mesh;
  waves: THREE.Vector4[];
}

function polarGrid(rings: number, segs: number): THREE.BufferGeometry {
  const pos = new Float32Array((rings + 1) * segs * 3);
  let v = 0;
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos[v++] = Math.cos(a);
      pos[v++] = Math.sin(a);
      pos[v++] = i / rings;
    }
  }
  const idx = new Uint32Array(rings * segs * 6);
  let k = 0;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      const a = i * segs + j;
      const b = i * segs + j1;
      const c = (i + 1) * segs + j;
      const d = (i + 1) * segs + j1;
      idx[k++] = a;
      idx[k++] = b;
      idx[k++] = c;
      idx[k++] = b;
      idx[k++] = d;
      idx[k++] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

/**
 * The sea: tide level from the St Helier harmonics, waves from the wind, drawn as one mesh that
 * follows the viewer. Rendered in its own pass after the opaque world so that it can refract it.
 */
export class Ocean implements WorldModule {
  readonly mesh: THREE.Mesh;
  sea!: SeaState;
  /** set to a number to pin the water level (m above datum) instead of following the tide */
  levelOverride: number | null = null;
  /** swell arriving from the Atlantic: height (m), period (s), heading it travels towards (deg from north) */
  swell = { height: 0.35, period: 9.5, heading: 105 };
  /** open-water distance the wind has had to raise the sea (m) */
  fetch = 60000;

  private cascades: CascadeGpu[] = [];
  private uniforms: Record<string, THREE.IUniform>;
  private size = 256;
  private rings = 132;
  private segs = 192;
  private windKey = '';

  constructor(overview: THREE.Texture, quality: Quality) {
    const px = overview.image.width as number;
    this.uniforms = {
      uDisp0: { value: null },
      uDisp1: { value: null },
      uDisp2: { value: null },
      uDisp3: { value: null },
      uGrad0: { value: null },
      uGrad1: { value: null },
      uGrad2: { value: null },
      uGrad3: { value: null },
      uCascInvL: { value: new THREE.Vector4() },
      uCascTexel: { value: new THREE.Vector4() },
      uCascOffA: { value: new THREE.Vector4() },
      uCascOffB: { value: new THREE.Vector4() },
      uCascMss: { value: new THREE.Vector4() },
      uAniso: { value: 4 },
      uCamW: { value: new THREE.Vector3() },
      uGrid: { value: new THREE.Vector4() },
      uGridAng: { value: 0.03 },
      uOverview: { value: overview },
      uOverviewMap: { value: new THREE.Vector4(WORLD_X0, WORLD_Z0, (1 / ROOT_SIZE) * ((px - 1) / px), 0.5 / px) },
      uShoal: { value: 1 },
      uHs: { value: 0.5 },
      uFoamJ: { value: 0.3 },
      // coastal Channel water: strongly absorbs red, a little blue (dissolved organics), least green
      uAbsorb: { value: new THREE.Vector3(0.39, 0.088, 0.105) },
      uScatter: { value: new THREE.Vector3(0.0035, 0.024, 0.0235) },
      uNoise: { value: noiseTexture() },
      uNoiseOff: { value: new THREE.Vector4() },
      uSeaLevel: G.uSeaLevel,
      uCurvature: G.uCurvature,
      uKeyDir: G.uKeyDir,
      uKeyColor: G.uKeyColor,
      uAmbientSky: G.uAmbientSky,
      uOpaqueColor: G.uOpaqueColor,
      uOpaqueDepth: G.uOpaqueDepth,
      uInvResolution: G.uInvResolution,
      uCameraNear: G.uCameraNear,
      uCameraFar: G.uCameraFar,
      uReversedDepth: G.uReversedDepth,
      uTime: G.uTime,
      uWind: G.uWind,
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: OCEAN_VERT, fragmentShader: OCEAN_FRAG, uniforms: this.uniforms });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.name = 'ocean';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.layers.set(LAYER_SEE_THROUGH);
    this.setQuality(quality);
  }

  setQuality(q: Quality): void {
    const size = q.name === 'low' ? 128 : 256;
    const rings = q.name === 'low' ? 96 : q.name === 'medium' ? 132 : 176;
    const segs = q.name === 'low' ? 128 : q.name === 'medium' ? 192 : 256;
    if (rings !== this.rings || segs !== this.segs || !this.mesh.geometry.index) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = polarGrid(rings, segs);
      this.rings = rings;
      this.segs = segs;
    }
    if (size !== this.size || this.cascades.length === 0) {
      this.size = size;
      for (const c of this.cascades) {
        c.rt.dispose();
        (c.mesh.material as THREE.Material).dispose();
      }
      this.cascades = [];
      this.windKey = '';
    }
    this.uniforms.uAniso.value = Math.max(1, q.anisotropy);
    for (const c of this.cascades) c.rt.textures[1].anisotropy = q.anisotropy;
    this.anisotropy = q.anisotropy;
  }
  private anisotropy = 4;

  private rebuild(): void {
    const w = G.uWind.value;
    const head = (this.swell.heading * Math.PI) / 180;
    this.sea = buildSeaState({
      windX: w.x,
      windZ: w.y,
      fetch: this.fetch,
      swellHeight: this.swell.height,
      swellPeriod: this.swell.period,
      swellX: Math.sin(head),
      swellZ: -Math.cos(head),
      components: N_WAVES,
      cascades: 4,
    });
    const u = this.uniforms;
    const L = this.sea.cascades.map((c) => c.length);
    (u.uCascInvL.value as THREE.Vector4).set(1 / L[0], 1 / L[1], 1 / L[2], 1 / L[3]);
    (u.uCascTexel.value as THREE.Vector4).set(L[0] / this.size, L[1] / this.size, L[2] / this.size, L[3] / this.size);
    const m = this.sea.cascades.map((c) => c.slopeVariance);
    (u.uCascMss.value as THREE.Vector4).set(m[0], m[1], m[2], m[3]);
    u.uHs.value = this.sea.hs;
    u.uShoal.value = Math.max(0.5, 1.4 * this.sea.hs);
    // crests start to break in a fresh breeze; in light airs there are no white horses
    const U = this.sea.windSpeed;
    u.uFoamJ.value = 0.12 + 0.5 * Math.min(1, Math.max(0, (U - 4.5) / 10));

    for (let i = 0; i < this.sea.cascades.length; i++) {
      const c = this.sea.cascades[i];
      let gpu = this.cascades[i];
      if (!gpu) {
        const rt = new THREE.WebGLRenderTarget(this.size, this.size, {
          count: 2,
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearMipmapLinearFilter,
          magFilter: THREE.LinearFilter,
          wrapS: THREE.RepeatWrapping,
          wrapT: THREE.RepeatWrapping,
          generateMipmaps: true,
          depthBuffer: false,
          colorSpace: THREE.NoColorSpace,
        });
        rt.textures[1].anisotropy = this.anisotropy;
        const waves: THREE.Vector4[] = [];
        for (let k = 0; k < N_WAVES; k++) waves.push(new THREE.Vector4());
        const mat = new THREE.ShaderMaterial({
          vertexShader: FS_VERT,
          fragmentShader: CASCADE_FRAG,
          glslVersion: THREE.GLSL3,
          uniforms: { uWave: { value: waves }, uPatch: { value: c.length }, uChop: { value: c.chop } },
          depthTest: false,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(tri, mat);
        mesh.frustumCulled = false;
        gpu = { rt, mesh, waves };
        this.cascades[i] = gpu;
        u[`uDisp${i}`].value = rt.textures[0];
        u[`uGrad${i}`].value = rt.textures[1];
      }
      const mu = (gpu.mesh.material as THREE.ShaderMaterial).uniforms;
      mu.uPatch.value = c.length;
      mu.uChop.value = c.chop;
    }
  }

  update(app: App): void {
    const w = G.uWind.value;
    const key = `${w.x.toFixed(2)},${w.y.toFixed(2)},${this.swell.height},${this.swell.period},${this.swell.heading},${this.fetch},${this.size}`;
    if (key !== this.windKey) {
      this.windKey = key;
      this.rebuild();
    }
    G.uSeaLevel.value = this.levelOverride ?? tideHeight(app.clock.ms);

    // advance the waves (phases wrapped on the CPU in double precision) and redraw the cascades
    const t = performance.now() / 1000;
    const r = app.renderer;
    const prevTarget = r.getRenderTarget();
    const TAU = Math.PI * 2;
    for (let i = 0; i < this.cascades.length; i++) {
      const gpu = this.cascades[i];
      const ws = this.sea.cascades[i].waves;
      for (let k = 0; k < N_WAVES; k++) {
        const wv = ws[k];
        gpu.waves[k].set(wv.kx, wv.kz, wv.amp, (((wv.phase - wv.omega * t) % TAU) + TAU) % TAU);
      }
      r.setRenderTarget(gpu.rt);
      r.render(gpu.mesh, cam2);
    }
    r.setRenderTarget(prevTarget);

    const c = app.camera.position;
    const u = this.uniforms;
    (u.uCamW.value as THREE.Vector3).copy(c);
    const L = this.sea.cascades.map((x) => x.length);
    const fr = (v: number, l: number): number => v / l - Math.floor(v / l);
    (u.uCascOffA.value as THREE.Vector4).set(fr(c.x, L[0]), fr(c.z, L[0]), fr(c.x, L[1]), fr(c.z, L[1]));
    (u.uCascOffB.value as THREE.Vector4).set(fr(c.x, L[2]), fr(c.z, L[2]), fr(c.x, L[3]), fr(c.z, L[3]));
    (u.uNoiseOff.value as THREE.Vector4).set(fr(c.x, 9.3), fr(c.z, 9.3), fr(c.x, 2.1), fr(c.z, 2.1));
    // grid: fine under the viewer, stretched when looking down from a height
    const above = Math.max(0, c.y - G.uSeaLevel.value);
    const r0 = 0.6 * Math.max(1, above / 3);
    const K = 1 + 100000 / 0.6;
    (u.uGrid.value as THREE.Vector4).set(r0, K, app.camera.far * 0.95, Math.log(K) / this.rings);
    u.uGridAng.value = (Math.PI * 2) / this.segs;
  }
}
