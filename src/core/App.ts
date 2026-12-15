import * as THREE from 'three';
import { G } from './globals';
import { QUALITY, detectGpu, type GpuInfo, type Quality, type QualityName } from './quality';
import { WorldClock } from './WorldClock';
import { SkySystem, LUX_PER_UNIT, exposureKey } from '../sky/SkySystem';
import { METER_LEVELS, PostChain } from '../post/PostChain';
import { FirstPersonControls, type GroundProbe } from '../controls/FirstPerson';
import { installMaterialPatches } from '../materials/patch';
import { llToWorld, worldToLl } from '../geo/projection';

export interface AppOptions {
  canvas: HTMLCanvasElement;
  quality?: QualityName;
}

/** Render layer of surfaces drawn in a second pass that can sample the opaque scene behind them (water). */
export const LAYER_SEE_THROUGH = 2;

export interface WorldModule {
  /** called every frame before rendering */
  update(app: App, dt: number): void;
  /** true when everything needed for the current view has streamed in */
  idle?(): boolean;
  setQuality?(q: Quality): void;
}

export class App {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sky: SkySystem;
  readonly post: PostChain;
  readonly controls: FirstPersonControls;
  readonly clock = new WorldClock();
  readonly keyLight: THREE.DirectionalLight;
  readonly gpu: GpuInfo;
  readonly modules: WorldModule[] = [];
  quality: Quality;
  exposure = 4;
  /** manual exposure compensation in stops */
  exposureBias = 0;
  /** dynamic resolution scale */
  renderScale = 1;
  fps = 60;
  frameMs = 16;
  frameCount = 0;
  ground: GroundProbe = { height: () => 0, seaLevel: () => G.uSeaLevel.value };
  /** set when something lives on LAYER_SEE_THROUGH: enables the second render pass */
  seeThrough = false;
  onFrame: ((dt: number) => void) | null = null;

  private lastT = performance.now();
  private lastJump = -1;
  private settleFrames = 0;
  private slowAccum = 0;
  private fastAccum = 0;
  private running = false;
  private cssW = 1;
  private cssH = 1;

  constructor(opts: AppOptions) {
    installMaterialPatches();
    const canvas = opts.canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      depth: false,
      powerPreference: 'high-performance',
      reversedDepthBuffer: true,
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.info.autoReset = false;
    r.autoClear = false; // targets are cleared explicitly; several passes draw into the same one
    this.gpu = detectGpu(r);
    this.quality = QUALITY[opts.quality ?? this.gpu.tier];
    const reversed = r.capabilities.reversedDepthBuffer;
    G.uReversedDepth.value = reversed ? 1 : 0;

    this.camera = new THREE.PerspectiveCamera(62, 1, reversed ? 0.2 : 0.5, reversed ? 120000 : 45000);
    G.uCameraNear.value = this.camera.near;
    G.uCameraFar.value = this.camera.far;
    this.scene.add(this.camera);
    // enables the (patched) fog chunks = aerial perspective on built-in materials
    this.scene.fog = new THREE.FogExp2(0x000000, 1e-9);

    this.sky = new SkySystem();
    this.scene.add(this.sky.dome);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1);
    this.keyLight.castShadow = false;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.post = new PostChain(r, this.quality);
    this.controls = new FirstPersonControls(this.camera, canvas, {
      height: (x, z) => this.ground.height(x, z),
      seaLevel: () => this.ground.seaLevel(),
      collide: (x, z, y, rad, out) => (this.ground.collide ? this.ground.collide(x, z, y, rad, out) : out.set(x, z)),
      outside: (x, z, out) => (this.ground.outside ? this.ground.outside(x, z, out) : (out.set(x, z), true)),
    });

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(name: QualityName): void {
    this.quality = QUALITY[name];
    this.renderScale = 1;
    this.post.setQuality(this.quality);
    for (const m of this.modules) m.setQuality?.(this.quality);
    this.resize();
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.cssW = w;
    this.cssH = h;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioMax);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyRenderScale();
  }

  private applyRenderScale(): void {
    const pr = this.renderer.getPixelRatio();
    this.post.setSize(this.cssW * pr * this.renderScale, this.cssH * pr * this.renderScale);
  }

  /** Teleport by latitude / longitude. */
  goTo(lat: number, lon: number, yawDeg?: number, heightAboveGround?: number, pitchDeg?: number): void {
    const p = llToWorld(lat, lon);
    if (heightAboveGround !== undefined && heightAboveGround > 3) {
      const g = this.ground.height(p.x, p.z) ?? 0;
      this.controls.setMode('fly');
      this.controls.teleport(p.x, p.z, yawDeg, Math.max(g, this.ground.seaLevel()) + heightAboveGround, pitchDeg);
    } else {
      this.controls.teleport(p.x, p.z, yawDeg, undefined, pitchDeg);
    }
    this.settleFrames = 0;
  }

  whereAmI(): { lat: number; lon: number; height: number; yawDeg: number; pitchDeg: number } {
    const p = this.controls.position;
    const ll = worldToLl(p.x, p.z);
    return { lat: ll.lat, lon: ll.lon, height: p.y, yawDeg: ((this.controls.yaw * 180) / Math.PI + 360) % 360, pitchDeg: (this.controls.pitch * 180) / Math.PI };
  }

  /** True when all streaming modules are idle and the exposure has had time to settle. */
  isSettled(): boolean {
    return this.settleFrames > 45 && this.modules.every((m) => (m.idle ? m.idle() : true));
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    const loop = () => {
      if (!this.running) return;
      this.frame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
  }

  frame(): void {
    const now = performance.now();
    const dt = Math.min((now - this.lastT) / 1000, 0.25);
    this.lastT = now;
    const nowSec = now / 1000;
    this.frameCount++;
    this.frameMs += (dt * 1000 - this.frameMs) * 0.08;
    this.fps = 1000 / Math.max(this.frameMs, 0.1);
    G.uTime.value = nowSec;

    this.clock.update(dt);
    this.controls.update(dt);
    this.onFrame?.(dt);
    for (const m of this.modules) m.update(this, dt);
    if (this.modules.every((m) => (m.idle ? m.idle() : true))) this.settleFrames++;
    else this.settleFrames = 0;

    this.updateExposure(dt);
    const r = this.renderer;
    this.sky.update(r, this.camera, this.clock.ms, this.exposure, nowSec);
    if (this.lastJump !== this.clock.jumps) {
      // the time jumped: start from the analytic estimate instead of adapting across 20 stops
      this.lastJump = this.clock.jumps;
      this.exposure = this.sky.guessExposure();
      this.post.meterValid = false;
      this.settleFrames = 0;
      this.sky.update(r, this.camera, this.clock.ms, this.exposure, nowSec);
    }

    // key light for built-in materials
    const k = G.uKeyColor.value;
    this.keyLight.color.setRGB(k.x, k.y, k.z);
    this.keyLight.intensity = 1;
    this.keyLight.target.position.copy(this.camera.position);
    this.keyLight.position.copy(this.camera.position).addScaledVector(G.uKeyDir.value, 2000);
    this.keyLight.target.updateMatrixWorld();
    if (this.sky.envTexture) {
      this.scene.environment = this.sky.envTexture;
      this.scene.environmentIntensity = this.exposure / this.sky.envExposure;
    }

    r.info.reset();
    const post = this.post;
    r.setRenderTarget(post.sceneRT);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    this.camera.layers.set(0);
    r.render(this.scene, this.camera);
    if (this.seeThrough) {
      // water and other see-through surfaces: drawn after, and sampling, the opaque scene
      post.copyOpaque();
      G.uOpaqueColor.value = post.opaqueRT.texture;
      G.uOpaqueDepth.value = post.opaqueRT.depthTexture;
      G.uInvResolution.value.set(1 / post.opaqueRT.width, 1 / post.opaqueRT.height);
      r.setRenderTarget(post.sceneRT);
      this.camera.layers.set(LAYER_SEE_THROUGH);
      r.render(this.scene, this.camera);
      this.camera.layers.set(0);
    }
    r.setRenderTarget(null);
    post.finish(nowSec, this.exposure, LUX_PER_UNIT / this.exposure);
    this.governor(dt);
  }

  private updateExposure(dt: number): void {
    const p = this.post;
    if (!p.meterValid) return;
    const measured = Math.pow(2, p.meteredLog2);
    const sceneLum = measured / p.meteredExposure; // engine radiance units
    const absCd = sceneLum * LUX_PER_UNIT;
    const target = exposureKey(absCd) * Math.pow(2, this.exposureBias);
    let desired = Math.min(Math.max(target / Math.max(sceneLum, 1e-12), 0.3), 5e8);
    // After dark the lights set a ceiling, as glare does for the eye: the exposure that shows a
    // starlit field would turn lit windows, and the lamps of a town across the bay, into sheets of
    // white. So the level that all but the brightest 0.3 % of the picture lies under is found, and
    // kept at or below white. By day that part is the sky or the sun's glitter, and is left to burn out.
    const dark = 1 - Math.min(1, Math.max(0, (Math.log10(Math.max(absCd, 1e-6)) + 0.3) / 1.3)); // 0 above 10 cd/m2, 1 below 0.5
    if (dark > 0) {
      const share = 0.003;
      const over = p.meteredOver;
      let level: number;
      if (over[0] < share) {
        level = METER_LEVELS[0] * Math.sqrt(Math.max(over[0] / share, 0.02));
      } else if (over[3] >= share) {
        level = METER_LEVELS[3] * 4;
      } else {
        let k = 0;
        while (k < 2 && over[k + 1] >= share) k++;
        const f = Math.log(over[k] / share) / Math.log(over[k] / Math.max(over[k + 1], 1e-5));
        level = METER_LEVELS[k] * Math.pow(METER_LEVELS[k + 1] / METER_LEVELS[k], Math.min(1, Math.max(0, f)));
      }
      const ceiling = (p.meteredExposure * METER_LEVELS[1]) / level;
      if (ceiling < desired) desired = Math.exp(Math.log(desired) + (Math.log(ceiling) - Math.log(desired)) * dark);
    }
    const rate = desired < this.exposure ? 3.2 : 1.6; // eyes adapt faster to bright than to dark
    const a = 1 - Math.exp(-dt * rate);
    this.exposure = Math.exp(Math.log(this.exposure) + (Math.log(desired) - Math.log(this.exposure)) * a);
  }

  /** Dynamic resolution: trade pixels for frame rate on slow machines, give them back when there is headroom. */
  private governor(dt: number): void {
    const targetMs = this.quality.name === 'low' ? 1000 / 40 : 1000 / 55;
    if (this.frameCount < 90 || document.hidden) return;
    if (this.frameMs > targetMs * 1.2) {
      this.slowAccum += dt;
      this.fastAccum = 0;
    } else if (this.frameMs < targetMs * 0.72) {
      this.fastAccum += dt;
      this.slowAccum = 0;
    } else {
      this.slowAccum = 0;
      this.fastAccum = 0;
    }
    if (this.slowAccum > 1.2 && this.renderScale > this.quality.minScale) {
      this.renderScale = Math.max(this.quality.minScale, this.renderScale * 0.88);
      this.slowAccum = 0;
      this.applyRenderScale();
    } else if (this.fastAccum > 4 && this.renderScale < 1) {
      this.renderScale = Math.min(1, this.renderScale * 1.1);
      this.fastAccum = 0;
      this.applyRenderScale();
    }
  }
}
