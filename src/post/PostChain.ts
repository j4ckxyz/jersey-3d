import * as THREE from 'three';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { makePass, type FullscreenPass } from '../util/fullscreen';
import type { Quality } from '../core/quality';

const BLOOM_LEVELS = 6;

const DOWN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;     // 1 / source size
uniform float uKaris;    // 1 on the first downsample: suppress fireflies (the solar disc)
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 avg4(vec3 a, vec3 b, vec3 c, vec3 d) {
  if (uKaris > 0.5) {
    float wa = 1.0 / (1.0 + luma(a)), wb = 1.0 / (1.0 + luma(b)), wc = 1.0 / (1.0 + luma(c)), wd = 1.0 / (1.0 + luma(d));
    return (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  }
  return (a + b + c + d) * 0.25;
}
void main() {
  // 13-tap downsample (Jimenez, "Next Generation Post Processing in Call of Duty: AW")
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0,  2.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + t * vec2( 0.0,  2.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + t * vec2( 2.0,  2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0,  0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + t * vec2( 2.0,  0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + t * vec2( 0.0, -2.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + t * vec2( 2.0, -2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0,  1.0)).rgb;
  vec3 k = texture2D(tSrc, vUv + t * vec2( 1.0,  1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 m = texture2D(tSrc, vUv + t * vec2( 1.0, -1.0)).rgb;
  vec3 col = avg4(j, k, l, m) * 0.5
           + avg4(a, b, d, e) * 0.125 + avg4(b, c, e, f) * 0.125
           + avg4(d, e, g, h) * 0.125 + avg4(e, f, h, i) * 0.125;
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const UP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;      // smaller level (being upsampled)
uniform sampler2D tBase;     // this level's downsampled content
uniform vec2 uTexel;         // 1 / size of tSrc
uniform float uRadius;
void main() {
  vec2 t = uTexel * uRadius;
  vec3 s = texture2D(tSrc, vUv + t * vec2(-1.0,  1.0)).rgb
         + texture2D(tSrc, vUv + t * vec2( 0.0,  1.0)).rgb * 2.0
         + texture2D(tSrc, vUv + t * vec2( 1.0,  1.0)).rgb
         + texture2D(tSrc, vUv + t * vec2(-1.0,  0.0)).rgb * 2.0
         + texture2D(tSrc, vUv).rgb * 4.0
         + texture2D(tSrc, vUv + t * vec2( 1.0,  0.0)).rgb * 2.0
         + texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + t * vec2( 0.0, -1.0)).rgb * 2.0
         + texture2D(tSrc, vUv + t * vec2( 1.0, -1.0)).rgb;
  gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, s / 16.0, 0.6), 1.0);
}
`;

const FINAL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uCdPerUnit;   // cd/m2 that one unit of the picture stands for
uniform float uTime;
uniform float uVignette;
uniform float uLookPower;
uniform float uLookSat;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// AgX display transform (Troy Sobotka's AgX as implemented in Blender / Filament / three.js,
// rec.2020 working primaries) with the ASC-CDL style "look" stage exposed.
const mat3 REC2020_TO_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const mat3 SRGB_TO_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
const mat3 AGX_INSET = mat3(
  vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
  vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
  vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
const mat3 AGX_OUTSET = mat3(
  vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
  vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
  vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agx(vec3 color) {
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  color = AGX_INSET * (SRGB_TO_REC2020 * color);
  color = clamp((log2(max(color, 1e-10)) - minEv) / (maxEv - minEv), 0.0, 1.0);
  color = agxContrast(color);
  // look: power (contrast) and saturation, applied on the log-encoded image like Blender's looks
  color = pow(max(color, vec3(0.0)), vec3(uLookPower));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = luma + uLookSat * (color - luma);
  color = AGX_OUTSET * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = REC2020_TO_SRGB * color;
  return clamp(color, 0.0, 1.0);
}

void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (uBloom > 0.0) c = mix(c, texture2D(tBloom, vUv).rgb, uBloom);
  // scotopic vision: in the dark, colour fades and shifts towards blue - in the dark parts of the
  // picture only: a lit window or the pool of light under a lamp keeps its colour
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float rods = 1.0 - smoothstep(-2.6, -0.2, log(max(l * uCdPerUnit, 1e-9)) * 0.4342945);
  c = mix(c, l * vec3(0.62, 0.86, 1.32), rods * 0.75);
  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * dot(q, q) * 1.4;
  c = agx(c);
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  // noise dither: removes banding in skies and night gradients
  float n = hash12(gl_FragCoord.xy + fract(uTime) * 61.0) + hash12(gl_FragCoord.yx * 1.31 + 17.0) - 1.0;
  c += n / 255.0;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

const METER_A_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform vec2 uStep;
void main() {
  float acc = 0.0;
  // how many of the sixteen samples are brighter than each of four levels, a factor of four apart:
  // from these the meter finds how bright the brightest part of the picture is
  vec4 n = vec4(0.0);
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
    vec2 o = (vec2(float(i), float(j)) - 1.5) * uStep;
    vec3 c = texture2D(tScene, vUv + o).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    acc += log2(clamp(l, 1e-6, 64.0));
    n += step(vec4(0.45, 1.8, 7.2, 28.8), vec4(l));
  }
  // (two counts of 0..16 to a channel: whole numbers that a half float holds exactly)
  gl_FragColor = vec4(acc / 16.0, n.x + 17.0 * n.y, n.z + 17.0 * n.w, 1.0);
}
`;

const METER_B_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tLog;
void main() {
  float acc = 0.0;
  float wsum = 0.0;
  vec4 n = vec4(0.0);
  for (int i = 0; i < 64; i++) for (int j = 0; j < 36; j++) {
    vec2 uv = (vec2(float(i), float(j)) + 0.5) / vec2(64.0, 36.0);
    // favour the centre and the lower part of the frame (the land, not the sky)
    vec2 q = uv - vec2(0.5, 0.42);
    float w = exp(-dot(q, q) * 3.0) * mix(1.0, 0.45, smoothstep(0.55, 0.95, uv.y));
    vec4 t = texelFetch(tLog, ivec2(i, j), 0);
    acc += t.r * w;
    wsum += w;
    vec2 hi2 = floor((t.gb + 0.5) / 17.0);
    n += vec4(t.g - 17.0 * hi2.x, hi2.x, t.b - 17.0 * hi2.y, hi2.y);
  }
  // the shares of the picture above the four levels, as square roots (finer steps where they are small)
  vec4 share = sqrt(n / (64.0 * 36.0 * 16.0));
  if (gl_FragCoord.x > 1.0) {
    gl_FragColor = vec4(share.zw, 0.0, 1.0);
    return;
  }
  float m = clamp((acc / wsum + 20.0) / 40.0, 0.0, 1.0);
  float hi = floor(m * 255.0) / 255.0;
  float lo = fract(m * 255.0);
  gl_FragColor = vec4(hi, lo, share.xy);
}
`;

/** the levels (pre-exposed luminance) above which the meter counts how much of the picture lies */
export const METER_LEVELS = [0.45, 1.8, 7.2, 28.8];

export class PostChain {
  sceneRT!: THREE.WebGLRenderTarget;
  /** resolved copy of the opaque scene (colour + depth), sampled by water and other see-through surfaces */
  opaqueRT!: THREE.WebGLRenderTarget;
  /** log2 of the weighted log-average luminance of the last metered frame (pre-exposed units) */
  meteredLog2 = Math.log2(0.15);
  /** the shares of that frame brighter than METER_LEVELS (pre-exposed units) */
  meteredOver = [0, 0, 0, 0];
  /** counts the readings */
  meterSerial = 0;
  /** exposure that was in force for the frame that produced meteredLog2 */
  meteredExposure = 1;
  meterValid = false;
  bloomStrength = 0.045;
  vignette = 0.22;
  /** AgX look: contrast (power on the log-encoded image) and saturation */
  lookPower = 1.22;
  lookSat = 1.32;

  private width = 1;
  private height = 1;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private ldrRT: THREE.WebGLRenderTarget | null = null;
  private meterA: THREE.WebGLRenderTarget;
  private meterB: THREE.WebGLRenderTarget;
  private downPass: FullscreenPass;
  private upPass: FullscreenPass;
  private finalPass: FullscreenPass;
  private fxaaPass: FullscreenPass;
  private meterAPass: FullscreenPass;
  private meterBPass: FullscreenPass;
  private meterBuf = new Uint8Array(8);
  private meterPending = false;
  private frame = 0;
  private black: THREE.DataTexture;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private quality: Quality,
  ) {
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.downPass = makePass(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } });
    this.upPass = makePass(UP_FRAG, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.0 } });
    this.finalPass = makePass(FINAL_FRAG, {
      tScene: { value: null },
      tBloom: { value: this.black },
      uBloom: { value: 0 },
      uCdPerUnit: { value: 1 },
      uTime: { value: 0 },
      uVignette: { value: 0.22 },
      uLookPower: { value: 1.22 },
      uLookSat: { value: 1.32 },
    });
    this.fxaaPass = makePass(FXAAShader.fragmentShader, { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2() } });
    this.meterA = new THREE.WebGLRenderTarget(64, 36, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    this.meterB = new THREE.WebGLRenderTarget(2, 1, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    });
    this.meterAPass = makePass(METER_A_FRAG, { tScene: { value: null }, uStep: { value: new THREE.Vector2() } });
    this.meterBPass = makePass(METER_B_FRAG, { tLog: { value: this.meterA.texture } });
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.setSize(this.width, this.height, true);
  }

  /** width/height are in physical render pixels. */
  setSize(width: number, height: number, force = false): void {
    width = Math.max(2, Math.floor(width));
    height = Math.max(2, Math.floor(height));
    if (!force && width === this.width && height === this.height && this.sceneRT) return;
    this.width = width;
    this.height = height;
    this.sceneRT?.dispose();
    const reversed = this.renderer.capabilities.reversedDepthBuffer;
    const depthTexture = new THREE.DepthTexture(width, height, reversed ? THREE.FloatType : THREE.UnsignedIntType);
    depthTexture.format = THREE.DepthFormat;
    this.sceneRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture,
      samples: this.quality.msaa,
      generateMipmaps: false,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.opaqueRT?.dispose();
    const opaqueDepth = new THREE.DepthTexture(width, height, reversed ? THREE.FloatType : THREE.UnsignedIntType);
    opaqueDepth.format = THREE.DepthFormat;
    opaqueDepth.minFilter = THREE.NearestFilter;
    opaqueDepth.magFilter = THREE.NearestFilter;
    this.opaqueRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: opaqueDepth,
      samples: 0,
      generateMipmaps: false,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    for (const rt of this.down) rt.dispose();
    for (const rt of this.up) rt.dispose();
    this.down = [];
    this.up = [];
    if (this.quality.bloom) {
      let w = width;
      let h = height;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        w = Math.max(2, Math.floor(w / 2));
        h = Math.max(2, Math.floor(h / 2));
        const mk = () =>
          new THREE.WebGLRenderTarget(w, h, {
            type: THREE.HalfFloatType,
            format: THREE.RGBAFormat,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: false,
            generateMipmaps: false,
          });
        this.down.push(mk());
        if (i < BLOOM_LEVELS - 1) this.up.push(mk());
      }
    }
    this.ldrRT?.dispose();
    this.ldrRT = null;
    if (this.quality.fxaa) {
      this.ldrRT = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
        colorSpace: THREE.NoColorSpace,
      });
    }
  }

  /**
   * Copy what has been drawn into sceneRT so far (already resolved by three.js at the end of the
   * render call) into opaqueRT. A plain framebuffer blit: cheaper than a shader pass and exact.
   */
  copyOpaque(): void {
    const r = this.renderer;
    const gl = r.getContext() as WebGL2RenderingContext;
    const props = r.properties as unknown as { get(o: object): { __webglFramebuffer?: WebGLFramebuffer } };
    if (!props.get(this.opaqueRT).__webglFramebuffer) r.initRenderTarget(this.opaqueRT);
    const src = props.get(this.sceneRT).__webglFramebuffer;
    const dst = props.get(this.opaqueRT).__webglFramebuffer;
    if (!src || !dst) return;
    const state = r.state as unknown as { bindFramebuffer(target: number, fb: WebGLFramebuffer | null): boolean };
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  /** Run bloom, metering, tone mapping and anti-aliasing from sceneRT to the canvas. cdPerUnit: the luminance one unit of the picture stands for. */
  finish(timeSec: number, exposure: number, cdPerUnit: number): void {
    const r = this.renderer;
    this.frame++;
    let bloomTex: THREE.Texture = this.black;
    if (this.quality.bloom && this.down.length) {
      const d = this.downPass.material.uniforms;
      let src: THREE.Texture = this.sceneRT.texture;
      let sw = this.width;
      let sh = this.height;
      for (let i = 0; i < this.down.length; i++) {
        d.tSrc.value = src;
        d.uTexel.value.set(1 / sw, 1 / sh);
        d.uKaris.value = i === 0 ? 1 : 0;
        this.downPass.render(r, this.down[i]);
        src = this.down[i].texture;
        sw = this.down[i].width;
        sh = this.down[i].height;
      }
      const u = this.upPass.material.uniforms;
      let small: THREE.WebGLRenderTarget = this.down[this.down.length - 1];
      for (let i = this.up.length - 1; i >= 0; i--) {
        u.tSrc.value = small.texture;
        u.tBase.value = this.down[i].texture;
        u.uTexel.value.set(1 / small.width, 1 / small.height);
        this.upPass.render(r, this.up[i]);
        small = this.up[i];
      }
      bloomTex = small.texture;
    }

    // metering (every few frames, asynchronous read-back so the pipeline never stalls)
    if (this.frame % 4 === 0 && !this.meterPending) {
      const a = this.meterAPass.material.uniforms;
      a.tScene.value = this.sceneRT.texture;
      a.uStep.value.set(1 / 256, 1 / 144);
      this.meterAPass.render(r, this.meterA);
      this.meterBPass.render(r, this.meterB);
      this.meterPending = true;
      const exp = exposure;
      r.readRenderTargetPixelsAsync(this.meterB, 0, 0, 2, 1, this.meterBuf)
        .then(() => {
          const b = this.meterBuf;
          const m = (b[0] + b[1] / 255) / 255;
          this.meteredLog2 = m * 40 - 20;
          this.meteredOver = [b[2], b[3], b[4], b[5]].map((v) => (v / 255) * (v / 255));
          this.meteredExposure = exp;
          this.meterValid = true;
          this.meterSerial++;
        })
        .catch(() => {
          this.meterValid = false;
        })
        .finally(() => {
          this.meterPending = false;
        });
    }

    const f = this.finalPass.material.uniforms;
    f.tScene.value = this.sceneRT.texture;
    f.tBloom.value = bloomTex;
    f.uBloom.value = this.quality.bloom ? this.bloomStrength : 0;
    f.uCdPerUnit.value = cdPerUnit;
    f.uTime.value = timeSec;
    f.uVignette.value = this.vignette;
    f.uLookPower.value = this.lookPower;
    f.uLookSat.value = this.lookSat;
    if (this.ldrRT) {
      this.finalPass.render(r, this.ldrRT);
      const x = this.fxaaPass.material.uniforms;
      x.tDiffuse.value = this.ldrRT.texture;
      x.resolution.value.set(1 / this.width, 1 / this.height);
      this.fxaaPass.render(r, null);
    } else {
      this.finalPass.render(r, null);
    }
  }

  dispose(): void {
    this.sceneRT?.dispose();
    for (const rt of this.down) rt.dispose();
    for (const rt of this.up) rt.dispose();
    this.ldrRT?.dispose();
    this.meterA.dispose();
    this.meterB.dispose();
  }
}
