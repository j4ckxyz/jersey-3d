import * as THREE from 'three';
import { G } from '../core/globals';
import type { App, WorldModule } from '../core/App';
import type { Quality } from '../core/quality';
import { ROOT_SIZE, SAMPLES, WORLD_X0, WORLD_Z0, type TerrainData } from '../terrain/TerrainData';
import { FS_VERT } from '../util/fullscreen';
import { LAMP_UNIFORMS } from '../town/lamp.glsl';

/**
 * Sun (and moon) shadows for the whole world, from height maps instead of shadow-map cameras.
 *
 * Everything that casts a shadow is first drawn from straight above into an "occluder" map:
 * the height of the highest thing at each spot. From it a "shadow height" map is derived: for
 * every spot, the height below which the sun is hidden,
 *     S(x) = max over distance t up-sun of  H(x + t * dir) - t * tan(sun elevation)
 * which takes only ~10 cheap passes, because the reach can be doubled each time:
 *     S(x) <- max(S(x), S(x + 2^k * dir) - 2^k * tan(elevation)).
 * Shaders then test any point against S with a single texture read (shadow/shadow.glsl.ts).
 *
 * Two maps are kept: a far one over the whole island at the 32 m of the terrain overview (the
 * hills' shadows at a low sun), recomputed when the sun has moved; and a near one in 2 m cells
 * around the viewer holding terrain, trees and buildings, recomputed when the viewer has moved
 * on, something new has streamed in, or the sun has moved. The cost does not depend on how
 * much is in view, which is what makes shadows affordable on a small GPU.
 *
 * Other modules add what they cast to `occluders` (see vegetation/Trees.ts).
 *
 * Buildings and other things with hard edges go to `solids` instead. The sweep above works in
 * cells and rounds every corner; a wall's shadow has to be a straight line. So for these the
 * shadow heights are drawn outright: the thing itself from above, and from every edge of its
 * top a "skirt" that runs away from the sun, falling at the sun's slope - the top face of the
 * shadow it throws. That needs no passes at all and is exact; two maps hold it, one over the
 * ground of the near map and a fine one around the viewer (see town/Buildings.ts for a caster).
 */

const PROPAGATE_FRAG = /* glsl */ `
uniform sampler2D tPrev;
uniform sampler2D tFar;
uniform vec2 uStep;       // uv offset to the sample up-sun
uniform float uDrop;      // height the ray gains over that offset (m)
uniform vec4 uFarMap;     // near uv -> far uv: xy offset, z scale; w: 1 when the far map may be used
uniform float uBase;
varying vec2 vUv;
void main() {
  vec4 a = texture2D(tPrev, vUv);
  vec2 uv = vUv + uStep;
  vec2 b = vec2(-1.0e4, 0.0);
  if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) {
    b = texture2D(tPrev, uv).rg;
  } else if (uFarMap.w > 0.5) {
    vec2 f = texture2D(tFar, uv * uFarMap.z + uFarMap.xy).rg;
    b = vec2(f.r - uBase, f.g);
  }
  b.x -= uDrop;
  gl_FragColor = b.x > a.x ? vec4(b, a.ba) : a;
}
`;

const FAR_INIT_FRAG = /* glsl */ `
uniform sampler2D tHeight;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tHeight, vUv).r, 0.0, 0.0, 0.0);
}
`;

const FILL_FRAG = /* glsl */ `
void main() {
  gl_FragColor = vec4(-1000.0, 0.0, 0.0, 0.0);
}
`;

const TERRAIN_OCC_VERT = /* glsl */ `
uniform vec3 uTileRect;   // x0, z0, size (m)
uniform vec3 uOcc;        // map centre x, z (m), 1 / half size
varying vec2 vT;
void main() {
  vT = position.xy;
  vec2 w = uTileRect.xy + position.xy * uTileRect.z;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`;

const TERRAIN_OCC_FRAG = /* glsl */ `
uniform highp usampler2D uHeightTex;
uniform vec2 uHScale;
uniform float uOccBase;
varying vec2 vT;
void main() {
  vec2 f = clamp(vT, 0.0, 1.0) * ${(SAMPLES - 1).toFixed(1)};
  ivec2 i0 = ivec2(min(floor(f), ${(SAMPLES - 2).toFixed(1)}));
  vec2 a = f - vec2(i0);
  float h00 = float(texelFetch(uHeightTex, i0, 0).r);
  float h10 = float(texelFetch(uHeightTex, i0 + ivec2(1, 0), 0).r);
  float h01 = float(texelFetch(uHeightTex, i0 + ivec2(0, 1), 0).r);
  float h11 = float(texelFetch(uHeightTex, i0 + ivec2(1, 1), 0).r);
  float h = mix(mix(h00, h10, a.x), mix(h01, h11, a.x), a.y) * uHScale.x + uHScale.y - uOccBase;
  gl_FragColor = vec4(h, 0.0, h, 0.0);
}
`;

const quad = new THREE.BufferGeometry();
quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
quad.setIndex([0, 1, 2, 2, 1, 3]);

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));

interface TilePatch {
  mesh: THREE.Mesh;
  u: Record<string, THREE.IUniform>;
}

function placeholder(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array([-1e4, 0, -1e4, 0]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

/** metres covered by one repeat of the leaf pattern (must divide the anchor grid below) */
const NOISE_SPAN = 8;
const NOISE_ANCHOR = 512;

/**
 * The pattern that breaks the shade of foliage into flecks: tiling noise with features from
 * 0.15 m to 1.3 m, its values spread evenly over 0..1 so that "noise < x" is true over a share
 * x of the ground.
 */
function leafNoise(size = 256): THREE.DataTexture {
  const n = size * size;
  const f = new Float32Array(n);
  let seed = 20261214;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const octave = (cells: number, amp: number): void => {
    const lat = new Float32Array(cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < size; y++) {
      const v = (y / size) * cells;
      const y0 = Math.floor(v);
      const fy = v - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const ya = (y0 % cells) * cells;
      const yb = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * cells;
        const x0 = Math.floor(u);
        const fx = u - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const xa = x0 % cells;
        const xb = (x0 + 1) % cells;
        const top = lat[ya + xa] + (lat[ya + xb] - lat[ya + xa]) * sx;
        const bot = lat[yb + xa] + (lat[yb + xb] - lat[yb + xa]) * sx;
        f[y * size + x] += (top + (bot - top) * sy) * amp;
      }
    }
  };
  octave(6, 0.42);
  octave(17, 0.36);
  octave(53, 0.22);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => f[a] - f[b]);
  const data = new Uint8Array(n);
  for (let rank = 0; rank < n; rank++) data[order[rank]] = Math.round((rank / (n - 1)) * 255);
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export class ShadowField implements WorldModule {
  /** uniforms of shadow.glsl.ts: share these objects with every material that receives shadows */
  readonly uniforms = {
    uShadowNear: { value: placeholder() as THREE.Texture },
    uShadowNearRect: { value: new THREE.Vector4(0, 0, 1, 0) },
    uShadowFar: { value: placeholder() as THREE.Texture },
    uShadowFarRect: { value: new THREE.Vector4(0, 0, 1, 0) },
    uShadowSun: { value: new THREE.Vector4(0, 1, 1, 0) },
    uShadowNoise: { value: leafNoise() as THREE.Texture },
    uShadowCam: { value: new THREE.Vector4(0, 0, 0, 0) },
    uShadowSolid: { value: placeholder() as THREE.Texture },
    uShadowFine: { value: placeholder() as THREE.Texture },
    uShadowFineRect: { value: new THREE.Vector4(0, 0, 1, 0) },
    uShadowSolidInfo: { value: new THREE.Vector4(1, 1, 1, 0) },
    // the street lamps' light, read by the same materials (town/StreetLights.ts fills these in)
    ...LAMP_UNIFORMS,
  };
  /** soft things that cast shadows besides the terrain (trees): drawn from above into the near occluder map */
  readonly occluders = new THREE.Scene();
  /**
   * Hard-edged things (buildings, walls): meshes that write their height above `uOccBase` in red,
   * with MAX blending - their tops as seen from above, and the skirts of their edges (see above).
   */
  readonly solids = new THREE.Scene();
  /** shared by occluder materials: where the map being drawn is and what heights are relative to */
  readonly occUniforms = {
    uOcc: { value: new THREE.Vector3(0, 0, 1) },
    uOccBase: { value: 0 },
    /** xy: horizontal unit vector towards the light, z: tan(its elevation), w: the height (above the base) below which nothing needs a shadow */
    uOccSun: { value: new THREE.Vector4(0, 1, 1, 0) },
    /** the furthest a skirt need run (m) */
    uOccReach: { value: 100 },
  };
  /** span of the near map (m) */
  span = 2048;
  enabled = true;

  private size = 1024;
  private solidRT!: THREE.WebGLRenderTarget;
  private fineRT!: THREE.WebGLRenderTarget;
  private fineSize = 0;
  private fineCellBase = 0.25;
  private fineCell = 0.25;
  private fineLevel = 0;
  private fineCentre = new THREE.Vector2(1e9, 1e9);
  private fillMat: THREE.ShaderMaterial;
  private occRT!: THREE.WebGLRenderTarget;
  private ping!: THREE.WebGLRenderTarget;
  private pong!: THREE.WebGLRenderTarget;
  private farA: THREE.WebGLRenderTarget;
  private farB: THREE.WebGLRenderTarget;
  private farSize: number;
  private farSpan: number;
  private farOrigin = new THREE.Vector2();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private pass: THREE.Mesh;
  private passMat: THREE.ShaderMaterial;
  private initMat: THREE.ShaderMaterial;
  private terrainScene = new THREE.Scene();
  private patches: TilePatch[] = [];
  private centre = new THREE.Vector2(1e9, 1e9);
  private base = 0;
  private farDir = new THREE.Vector3(0, -1, 0);
  private nearDir = new THREE.Vector3(0, -1, 0);
  private dirty = true;
  private lastNear = -1e9;
  private signature = -1;
  private version = 0;
  private builtVersion = -1;
  private frame = 0;
  private clear = new THREE.Color();

  constructor(
    private renderer: THREE.WebGLRenderer,
    private data: TerrainData,
    private overview: THREE.Texture,
    quality: Quality,
  ) {
    const px = (overview.image as { width: number }).width;
    this.farSize = px;
    const cell = ROOT_SIZE / (px - 1);
    this.farSpan = px * cell;
    this.farOrigin.set(WORLD_X0 - cell / 2, WORLD_Z0 - cell / 2);
    const farOpts: THREE.RenderTargetOptions = {
      format: THREE.RGFormat,
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    };
    this.farA = new THREE.WebGLRenderTarget(px, px, farOpts);
    this.farB = new THREE.WebGLRenderTarget(px, px, farOpts);
    this.passMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERT,
      fragmentShader: PROPAGATE_FRAG,
      uniforms: {
        tPrev: { value: null },
        tFar: { value: null },
        uStep: { value: new THREE.Vector2() },
        uDrop: { value: 0 },
        uFarMap: { value: new THREE.Vector4() },
        uBase: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.initMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERT,
      fragmentShader: FAR_INIT_FRAG,
      uniforms: { tHeight: { value: overview } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fillMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FILL_FRAG, depthTest: false, depthWrite: false, toneMapped: false });
    this.pass = new THREE.Mesh(tri, this.passMat);
    this.pass.frustumCulled = false;
    this.setQuality(quality);
  }

  setQuality(q: Quality): void {
    const size = q.name === 'low' ? 512 : 1024;
    const cell = q.name === 'low' ? 3 : 2;
    this.span = size * cell;
    // solid things: red only, read cell by cell
    const solidOpts: THREE.RenderTargetOptions = {
      format: THREE.RedFormat,
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    };
    const fineSize = q.name === 'low' ? 512 : q.name === 'medium' ? 1024 : 2048;
    this.fineCellBase = q.name === 'low' ? 0.3125 : q.name === 'medium' ? 0.25 : 0.125;
    if (fineSize !== this.fineSize) {
      this.fineSize = fineSize;
      this.fineRT?.dispose();
      this.fineRT = new THREE.WebGLRenderTarget(fineSize, fineSize, solidOpts);
      this.fineCentre.set(1e9, 1e9);
    }
    if (size === this.size && this.occRT) {
      this.dirty = true;
      return;
    }
    this.size = size;
    this.occRT?.dispose();
    this.ping?.dispose();
    this.pong?.dispose();
    this.solidRT?.dispose();
    this.solidRT = new THREE.WebGLRenderTarget(size, size, solidOpts);
    const opts: THREE.RenderTargetOptions = {
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      colorSpace: THREE.NoColorSpace,
    };
    this.occRT = new THREE.WebGLRenderTarget(size, size, opts);
    this.ping = new THREE.WebGLRenderTarget(size, size, opts);
    this.pong = new THREE.WebGLRenderTarget(size, size, opts);
    this.dirty = true;
  }

  /** Call when something that casts shadows has been added, removed or changed. */
  touch(): void {
    this.version++;
  }

  /** counts the changes to what casts shadows */
  get changes(): number {
    return this.version;
  }

  /**
   * Draw the tops of the solid things (roofs), as heights above datum, into a map of `span`
   * metres centred on (cx, cz); -1000 where there is none. The street lamps use it to find
   * what stands between a lamp and the ground it would light. The target must be a float one
   * with a red channel; x0, y0, size: the square of it to draw into.
   */
  drawRoofs(target: THREE.WebGLRenderTarget, cx: number, cz: number, span: number): void {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const half = span / 2;
    this.occUniforms.uOcc.value.set(cx, cz, 1 / half);
    this.occUniforms.uOccBase.value = 0;
    for (const o of this.solids.children) {
      const rect = o.userData.rect as [number, number, number, number] | undefined;
      o.visible = !o.userData.skirt && (!rect || !(rect[0] > cx + half || rect[1] > cz + half || rect[2] < cx - half || rect[3] < cz - half));
    }
    this.pass.material = this.fillMat;
    this.draw(target, this.pass);
    r.render(this.solids, this.cam);
    r.setRenderTarget(prev);
  }

  idle(): boolean {
    return !this.dirty && this.builtVersion === this.version;
  }

  update(app: App): void {
    this.frame++;
    const key = G.uKeyDir.value;
    const flat = Math.hypot(key.x, key.z);
    const kc = G.uKeyColor.value;
    const lit = this.enabled && key.y > 0.012 && kc.x + kc.y + kc.z > 0 && flat > 1e-4;
    const sun = this.uniforms.uShadowSun.value;
    if (!lit) {
      sun.w = 0;
      this.dirty = false;
      this.builtVersion = this.version;
      return;
    }
    const cam = app.camera.position;
    const now = performance.now();

    // far map: when the light has moved a fifth of a degree
    let moved = false;
    if (key.dot(this.farDir) < 0.999994) {
      this.farDir.copy(key);
      this.computeFar();
      moved = true;
    }

    // near map: follow the viewer in strides, so that it is not redone for every step taken
    const stride = this.span / 16;
    if (Math.abs(cam.x - this.centre.x) > this.span / 8 || Math.abs(cam.z - this.centre.y) > this.span / 8) {
      this.centre.set(Math.round(cam.x / stride) * stride, Math.round(cam.z / stride) * stride);
      this.base = Math.round(this.data.heightAt(cam.x, cam.z) ?? 0);
      this.dirty = true;
      moved = true;
    }
    if (moved || key.dot(this.nearDir) < 0.999994) this.dirty = true;
    if (this.frame % 12 === 0) {
      // terrain tiles that have streamed in or out change what the map is built from
      let sig = 0;
      const half = this.span / 2;
      for (const t of this.data.tiles.values()) {
        if (t.state !== 'ready') continue;
        if (t.x0 > this.centre.x + half || t.z0 > this.centre.y + half || t.x0 + t.size < this.centre.x - half || t.z0 + t.size < this.centre.y - half) continue;
        sig += (t.level + 1) * 7919 + t.tx * 31 + t.ty;
      }
      if (sig !== this.signature) {
        this.signature = sig;
        this.dirty = true;
      }
    }
    if (this.builtVersion !== this.version) this.dirty = true;

    // the fine map of solid things follows the viewer in shorter strides; its cells grow with height above the ground
    const above = cam.y - (this.data.heightAt(cam.x, cam.z) ?? 0);
    if (this.fineLevel < 2 && above > [55, 165][this.fineLevel]) this.fineLevel++;
    else if (this.fineLevel > 0 && above < [45, 135][this.fineLevel - 1]) this.fineLevel--;
    const fcell = this.fineCellBase * 2 ** this.fineLevel;
    const fspan = this.fineSize * fcell;
    const fstride = fspan / 16;
    let fineMoved = false;
    if (fcell !== this.fineCell || Math.abs(cam.x - this.fineCentre.x) > fspan / 8 || Math.abs(cam.z - this.fineCentre.y) > fspan / 8) {
      this.fineCell = fcell;
      this.fineCentre.set(Math.round(cam.x / fstride) * fstride, Math.round(cam.z / fstride) * fstride);
      fineMoved = true;
    }

    let redone = false;
    if (this.dirty && (moved || now - this.lastNear > 250)) {
      this.nearDir.copy(key);
      this.computeNear();
      this.lastNear = now;
      this.dirty = false;
      this.builtVersion = this.version;
      redone = true;
    }
    if (redone || fineMoved) this.computeFine();
    this.uniforms.uShadowFineRect.value.set(this.fineCentre.x - fspan / 2 - cam.x, this.fineCentre.y - fspan / 2 - cam.z, 1 / fspan, 0);
    this.uniforms.uShadowSolidInfo.value.set(this.size, this.fineSize, fcell, this.span / this.size);

    const nr = this.uniforms.uShadowNearRect.value;
    nr.set(this.centre.x - this.span / 2 - cam.x, this.centre.y - this.span / 2 - cam.z, 1 / this.span, this.base);
    this.uniforms.uShadowFarRect.value.set(this.farOrigin.x - cam.x, this.farOrigin.y - cam.z, 1 / this.farSpan, 0);
    sun.set(this.nearDir.x / flat, this.nearDir.z / flat, Math.max(this.nearDir.y, 0.012) / flat, 1);

    // where the camera is in the leaf pattern. The pattern is squeezed along the light (flecks
    // lengthen as the sun sinks) about an anchor near the viewer, so it barely creeps as the sun moves.
    const squeeze = 1 - Math.max(0.3, Math.min(1, this.nearDir.y));
    const ax = cam.x - Math.round(cam.x / NOISE_ANCHOR) * NOISE_ANCHOR;
    const az = cam.z - Math.round(cam.z / NOISE_ANCHOR) * NOISE_ANCHOR;
    const along = (ax * sun.x + az * sun.y) * squeeze;
    const wrap = (v: number): number => v - Math.floor(v / NOISE_SPAN) * NOISE_SPAN;
    this.uniforms.uShadowCam.value.set(wrap(ax - sun.x * along), wrap(az - sun.y * along), G.uTime.value % 3600, squeeze);
  }

  private draw(target: THREE.WebGLRenderTarget, object: THREE.Object3D): void {
    const r = this.renderer;
    r.setRenderTarget(target);
    r.render(object, this.cam);
  }

  /** Run the doubling passes from `src`; returns the target holding the result. */
  private propagate(src: THREE.WebGLRenderTarget, a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget, dir: THREE.Vector3, size: number, cell: number, reach: number): THREE.WebGLRenderTarget {
    const u = this.passMat.uniforms;
    const flat = Math.hypot(dir.x, dir.z);
    const tan = Math.max(dir.y, 0.012) / flat;
    const dx = dir.x / flat;
    const dz = dir.z / flat;
    this.pass.material = this.passMat;
    let read = src;
    let write = a;
    // strides of 1, 2, 4 ... cells: any distance is a sum of some of them, so together they reach `reach` cells
    const passes = Math.ceil(Math.log2(reach));
    for (let k = 0; k < passes; k++) {
      const n = 2 ** k;
      u.tPrev.value = read.texture;
      (u.uStep.value as THREE.Vector2).set((dx * n) / size, (dz * n) / size);
      u.uDrop.value = n * cell * tan;
      this.draw(write, this.pass);
      read = write;
      write = read === a ? b : a;
    }
    return read;
  }

  private computeFar(): void {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const cell = this.farSpan / this.farSize;
    this.pass.material = this.initMat;
    // the far map is the terrain alone; start from its heights
    const scratch = this.uniforms.uShadowFar.value === this.farA.texture ? this.farB : this.farA;
    const other = scratch === this.farA ? this.farB : this.farA;
    this.draw(scratch, this.pass);
    const u = this.passMat.uniforms;
    (u.uFarMap.value as THREE.Vector4).set(0, 0, 1, 0);
    u.uBase.value = 0;
    // `other` may be the texture in use; it is only written after the first pass has read `scratch`
    const out = this.propagate(scratch, other, scratch, this.farDir, this.farSize, cell, 512);
    this.uniforms.uShadowFar.value = out.texture;
    r.setRenderTarget(prev);
  }

  private computeNear(): void {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const half = this.span / 2;
    this.occUniforms.uOcc.value.set(this.centre.x, this.centre.y, 1 / half);
    this.occUniforms.uOccBase.value = this.base;

    // 1. terrain, coarse tiles first so that finer ones overwrite them
    let n = 0;
    for (const t of this.data.tiles.values()) {
      if (t.state !== 'ready' || !t.heightTex) continue;
      if (t.x0 > this.centre.x + half || t.z0 > this.centre.y + half || t.x0 + t.size < this.centre.x - half || t.z0 + t.size < this.centre.y - half) continue;
      const p = this.patches[n] ?? (this.patches[n] = this.makePatch());
      n++;
      p.u.uHeightTex.value = t.heightTex;
      (p.u.uTileRect.value as THREE.Vector3).set(t.x0, t.z0, t.size);
      p.mesh.renderOrder = t.level;
      p.mesh.visible = true;
    }
    for (let i = n; i < this.patches.length; i++) this.patches[i].mesh.visible = false;
    r.setRenderTarget(this.occRT);
    r.getClearColor(this.clear);
    const alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(this.terrainScene, this.cam);

    // 2. everything else, keeping the highest
    for (const o of this.occluders.children) {
      const rect = o.userData.rect as [number, number, number, number] | undefined;
      o.visible = !rect || !(rect[0] > this.centre.x + half || rect[1] > this.centre.y + half || rect[2] < this.centre.x - half || rect[3] < this.centre.y - half);
    }
    r.render(this.occluders, this.cam);
    r.setClearColor(this.clear, alpha);

    // 3. shadow heights
    const u = this.passMat.uniforms;
    u.tFar.value = this.uniforms.uShadowFar.value;
    (u.uFarMap.value as THREE.Vector4).set(
      (this.centre.x - half - this.farOrigin.x) / this.farSpan,
      (this.centre.y - half - this.farOrigin.y) / this.farSpan,
      this.span / this.farSpan,
      1,
    );
    u.uBase.value = this.base;
    const scratch = this.uniforms.uShadowNear.value === this.ping.texture ? this.pong : this.ping;
    const other = scratch === this.ping ? this.pong : this.ping;
    const out = this.propagate(this.occRT, scratch, other, this.nearDir, this.size, this.span / this.size, this.size);
    this.uniforms.uShadowNear.value = out.texture;

    // 4. solid things over the same ground: drawn, not swept
    this.drawSolids(this.solidRT, this.centre.x, this.centre.y, this.span, -150);
    this.uniforms.uShadowSolid.value = this.solidRT.texture;
    r.setRenderTarget(prev);
  }

  private computeFine(): void {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    this.drawSolids(this.fineRT, this.fineCentre.x, this.fineCentre.y, this.fineSize * this.fineCell, -70);
    this.uniforms.uShadowFine.value = this.fineRT.texture;
    r.setRenderTarget(prev);
  }

  /** Draw the shadow heights of `solids` into a map centred on (cx, cz). drop: how far below the viewer's ground anything may lie that is to receive them (m). */
  private drawSolids(target: THREE.WebGLRenderTarget, cx: number, cz: number, span: number, drop: number): void {
    const half = span / 2;
    const dir = this.nearDir;
    const flat = Math.max(Math.hypot(dir.x, dir.z), 1e-4);
    const tan = Math.max(dir.y, 0.012) / flat;
    // nothing on the island lies lower than the sea bed that the lowest tide bares
    const floor = Math.max(this.base + drop, -8) - this.base;
    this.occUniforms.uOcc.value.set(cx, cz, 1 / half);
    this.occUniforms.uOccBase.value = this.base;
    this.occUniforms.uOccSun.value.set(dir.x / flat, dir.z / flat, tan, floor);
    this.occUniforms.uOccReach.value = span * 1.5;
    // shadows reach into the map from up-sun of it
    const reach = Math.min(span, 150 / tan);
    for (const o of this.solids.children) {
      const rect = o.userData.rect as [number, number, number, number] | undefined;
      o.visible = !rect || !(rect[0] > cx + half + reach || rect[1] > cz + half + reach || rect[2] < cx - half - reach || rect[3] < cz - half - reach);
    }
    this.pass.material = this.fillMat;
    this.draw(target, this.pass);
    this.renderer.render(this.solids, this.cam);
  }

  private makePatch(): TilePatch {
    const u: Record<string, THREE.IUniform> = {
      uHeightTex: { value: null },
      uTileRect: { value: new THREE.Vector3() },
      uHScale: { value: new THREE.Vector2(this.data.meta.height.scale, this.data.meta.height.offset) },
      uOcc: this.occUniforms.uOcc,
      uOccBase: this.occUniforms.uOccBase,
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: TERRAIN_OCC_VERT, fragmentShader: TERRAIN_OCC_FRAG, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(quad, mat);
    mesh.frustumCulled = false;
    this.terrainScene.add(mesh);
    return { mesh, u };
  }
}
