import * as THREE from 'three';
import { G } from '../core/globals';
import { LAYER_SEE_THROUGH, type App, type WorldModule } from '../core/App';
import type { Quality } from '../core/quality';
import { LUX_PER_UNIT, lampsOn } from '../sky/SkySystem';
import type { ShadowField } from '../shadow/ShadowField';
import { SHADOW_PARS } from '../shadow/shadow.glsl';
import { fetchRetry } from '../util/net';
import { LAMP_POINT_FRAG, LAMP_POINT_VERT, LAMP_POST_VERT, LAMP_SPLAT_FRAG, LAMP_SPLAT_VERT, LAMP_UNIFORMS, MAX_LAMP_TYPES, lampPostFrag } from './lamp.glsl';

/**
 * A kind of street lamp. To add one: append it here, give it a model in `lampModel`, and have
 * pipeline/build_lights.py write its index.
 */
export interface LampType {
  name: string;
  /** height of the lantern above the ground (m) */
  height: number;
  /** how far the lantern stands out from the column, towards the road (m) */
  arm: number;
  /** light reaching the ground (lm) */
  flux: number;
  /** how far the pool of light spreads along and across the road, in lantern heights */
  along: number;
  across: number;
  /** how far its middle lies from the foot of the column, towards the road, in lantern heights */
  throw: number;
  /** the colour of the light, at a luminance of 1 */
  colour: [number, number, number];
  /** luminous intensity towards the horizon (cd): what a distant viewer sees */
  horizon: number;
  /** the colour of the column */
  steel: [number, number, number];
  /** area of the glowing part (m2) */
  lens: number;
}

// LED lanterns as a camera half-adapted to them renders them: neutral white (4000 K) and warm white (3000 K)
const WHITE: [number, number, number] = [1.2, 0.96, 0.77];
const WARM: [number, number, number] = [1.38, 0.92, 0.64];
const GALVANISED: [number, number, number] = [0.3, 0.31, 0.32];

export const LAMP_TYPES: LampType[] = [
  { name: 'road', height: 8, arm: 1.0, flux: 6500, along: 1.7, across: 1.0, throw: 0.35, colour: WHITE, horizon: 35, steel: GALVANISED, lens: 0.09 },
  { name: 'main', height: 10, arm: 1.5, flux: 12500, along: 1.7, across: 1.05, throw: 0.4, colour: WHITE, horizon: 60, steel: GALVANISED, lens: 0.14 },
  { name: 'estate', height: 6, arm: 0.5, flux: 3200, along: 1.6, across: 1.0, throw: 0.3, colour: WARM, horizon: 20, steel: GALVANISED, lens: 0.06 },
  { name: 'wall', height: 6, arm: 0.9, flux: 4200, along: 1.5, across: 1.0, throw: 0.35, colour: WARM, horizon: 25, steel: [0.06, 0.065, 0.07], lens: 0.06 },
  { name: 'post', height: 4.5, arm: 0, flux: 2600, along: 1.3, across: 1.3, throw: 0, colour: WARM, horizon: 55, steel: [0.02, 0.024, 0.022], lens: 0.35 },
  // not a lamp: what a lit shop window spills on the pavement in front of it (drawn into the alpha of the lamp map)
  { name: 'shop', height: 2.6, arm: 0, flux: 1400, along: 1.2, across: 1.2, throw: 0.7, colour: [1, 1, 1], horizon: 0, steel: GALVANISED, lens: 1 },
];

type V3 = [number, number, number];

/** Collects the triangles of a lamp model: position, normal and which part each vertex belongs to. */
class Model {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  idx: number[] = [];

  /** a round bar from a to b, of radius ra at a and rb at b */
  tube(a: V3, b: V3, ra: number, rb: number, part: number, sides = 8): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(d.x) > 0.9) u.set(0, 0, 1);
    u.addScaledVector(d, -u.dot(d)).normalize();
    const v = new THREE.Vector3().crossVectors(d, u);
    const base = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2;
      const nx = u.x * Math.cos(t) + v.x * Math.sin(t);
      const ny = u.y * Math.cos(t) + v.y * Math.sin(t);
      const nz = u.z * Math.cos(t) + v.z * Math.sin(t);
      this.pos.push(a[0] + nx * ra, a[1] + ny * ra, a[2] + nz * ra, b[0] + nx * rb, b[1] + ny * rb, b[2] + nz * rb);
      this.nrm.push(nx, ny, nz, nx, ny, nz);
      this.part.push(part, part);
    }
    for (let i = 0; i < sides; i++) {
      const p = base + i * 2;
      this.idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
    }
  }

  /** a flat face with corners a, b, c, d in order and normal n */
  face(a: V3, b: V3, c: V3, d: V3, n: V3, part: number): void {
    const base = this.pos.length / 3;
    for (const p of [a, b, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nrm.push(n[0], n[1], n[2]);
      this.part.push(part);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** a box about (cx, cy, cz) */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, part: number): void {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    this.face([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], part);
    this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], part);
    this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], part);
    this.face([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], part);
    this.face([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], part);
    this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], part);
  }

  geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(this.part), 1));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * The model of a lamp: its foot at the origin, the road towards +z. Parts: 0 the column,
 * 1 the body of the lantern, 2 what glows.
 */
function lampModel(t: LampType): Model | null {
  if (t.name === 'shop') return null;
  const m = new Model();
  const H = t.height;
  if (t.name === 'post') {
    // a post-top lantern: a slim column, a cup, a frosted drum, a hat
    m.tube([0, 0, 0], [0, 0.9, 0], 0.075, 0.075, 0);
    m.tube([0, 0.9, 0], [0, H - 0.4, 0], 0.052, 0.045, 0);
    m.tube([0, H - 0.4, 0], [0, H - 0.25, 0], 0.05, 0.17, 1);
    m.tube([0, H - 0.25, 0], [0, H + 0.1, 0], 0.17, 0.2, 2, 10);
    m.tube([0, H + 0.1, 0], [0, H + 0.28, 0], 0.25, 0.03, 1, 10);
    return m;
  }
  const lw = t.name === 'main' ? 0.32 : 0.25;
  const ll = t.name === 'main' ? 0.75 : t.name === 'road' ? 0.62 : 0.5;
  let end = t.arm;
  if (t.name === 'wall') {
    // a bracket out of the wall behind
    m.tube([0, H - 0.35, -0.45], [0, H - 0.05, t.arm * 0.5], 0.028, 0.028, 0, 6);
    m.tube([0, H - 0.02, -0.45], [0, H - 0.02, t.arm], 0.03, 0.03, 0, 6);
    m.box(0, H - 0.18, -0.42, 0.14, 0.5, 0.03, 0);
  } else {
    // a tubular steel column: a stout foot with the door in it, a tapering shaft, a short arm
    m.tube([0, 0, 0], [0, 1.25, 0], 0.085, 0.085, 0);
    m.tube([0, 1.25, 0], [0, H - 0.3, 0], 0.07, 0.042, 0);
    m.tube([0, H - 0.3, 0], [0, H - 0.08, t.arm * 0.22 + 0.04], 0.04, 0.036, 0, 6);
    m.tube([0, H - 0.08, t.arm * 0.22 + 0.04], [0, H - 0.01, t.arm * 0.6], 0.036, 0.034, 0, 6);
    m.tube([0, H - 0.01, t.arm * 0.6], [0, H, t.arm], 0.034, 0.034, 0, 6);
    end = t.arm;
  }
  // the lantern: a flat LED head, its glass underneath
  const zc = end + ll / 2 - 0.08;
  m.box(0, H, zc, lw, 0.085, ll, 1);
  const y = H - 0.047;
  const hx = lw / 2 - 0.035;
  const hz = ll / 2 - 0.07;
  m.face([-hx, y, zc - hz], [hx, y, zc - hz], [hx, y, zc + hz], [-hx, y, zc + hz], [0, -1, 0], 2);
  return m;
}

interface PostSet {
  type: number;
  mesh: THREE.Mesh;
  inst: THREE.InstancedBufferAttribute;
  glow: THREE.Vector4;
}

/**
 * The street lamps of the island (pipeline/build_lights.py stands them along the lit streets).
 * They come on at dusk and do three things:
 *
 *   - light the ground, the walls and the trees around them, through two maps of their light
 *     drawn from above (town/lamp.glsl.ts) that every material reads;
 *   - stand in the street as columns and lanterns, near the viewer;
 *   - show as points of light from afar, all of them, however far.
 */
export class StreetLights implements WorldModule {
  readonly group = new THREE.Group();
  readonly stats = { lamps: 0, posts: 0 };
  /** 0 off .. 1 on */
  on = 0;
  /** what the lamps around the viewer throw on the ground when lit (lux) */
  lampLux = 0;
  enabled = true;

  private n: number;
  /** x, y, z, type | heading per lamp */
  private lamps: Float32Array;
  private kinds: Uint8Array;
  private headings: Float32Array;
  /** both maps: the fine one on the left, the coarse one beside it */
  private rt!: THREE.WebGLRenderTarget;
  /** the tops of the buildings over the ground of the fine map: what stands in a lamp's light */
  private roofRT!: THREE.WebGLRenderTarget;
  private builtChanges = -1;
  private lastNear = -1e9;
  private nearSize = 0;
  private nearCell = 1;
  private farSize = 0;
  private farCell = 16;
  private nearCentre = new THREE.Vector2(1e9, 1e9);
  private farCentre = new THREE.Vector2(1e9, 1e9);
  private splatScene = new THREE.Scene();
  private splatU: Record<string, THREE.IUniform>;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private clear = new THREE.Color();
  private posts: PostSet[] = [];
  private postOrigin = new THREE.Vector3(1e9, 0, 1e9);
  private postOriginRel = { value: new THREE.Vector3() };
  private postRange = { value: new THREE.Vector2(400, 1 / 60) };
  private range = 420;
  private points: THREE.Points;
  private pointU: Record<string, THREE.IUniform>;
  private frame = 0;

  private constructor(
    private app: App,
    bytes: ArrayBuffer,
    private shadows: ShadowField,
  ) {
    this.group.name = 'street lights';
    const dv = new DataView(bytes);
    const n = dv.getUint32(4, true);
    this.n = n;
    this.stats.lamps = n;
    this.lamps = new Float32Array(n * 3);
    this.kinds = new Uint8Array(n);
    this.headings = new Float32Array(n);
    const splat = new Float32Array(n * 4);
    const splatB = new Float32Array(n * 2);
    const far = new Float32Array(n * 3);
    const farType = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = 8 + i * 16;
      const x = dv.getFloat32(o, true);
      const z = dv.getFloat32(o + 4, true);
      const y = dv.getFloat32(o + 8, true);
      const kind = Math.min(dv.getUint8(o + 12), LAMP_TYPES.length - 1);
      const heading = (dv.getUint8(o + 13) / 256) * Math.PI * 2;
      this.lamps.set([x, y, z], i * 3);
      this.kinds[i] = kind;
      this.headings[i] = heading;
      splat.set([x, z, heading, kind], i * 4);
      const t = LAMP_TYPES[kind];
      splatB.set([y, t.arm > 0 ? t.arm + 0.2 : 0], i * 2);
      // the lantern itself, out on its arm
      far.set([x + Math.sin(heading) * t.arm, y + t.height, z + Math.cos(heading) * t.arm], i * 3);
      farType[i] = kind;
    }

    // --- the maps of their light ---------------------------------------------------------------
    const A: THREE.Vector4[] = [];
    const B: THREE.Vector4[] = [];
    const C: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_LAMP_TYPES; i++) {
      const t = LAMP_TYPES[Math.min(i, LAMP_TYPES.length - 1)];
      const e = t.flux / (2 * Math.PI * t.height * t.height);
      A.push(new THREE.Vector4(t.height, t.along, t.across, t.throw));
      B.push(new THREE.Vector4(t.colour[0] * e, t.colour[1] * e, t.colour[2] * e, t.name === 'shop' ? 1 : 0));
      C.push(new THREE.Vector4(t.colour[0], t.colour[1], t.colour[2], t.horizon));
    }
    this.splatU = {
      uField: { value: new THREE.Vector3() },
      uCell: { value: 1 },
      uSpan: { value: 1 },
      uTypeA: { value: A },
      uTypeB: { value: B },
      uRoofs: { value: null },
      uRoofsOn: { value: 0 },
    };
    const sg = new THREE.InstancedBufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    sg.setIndex([0, 1, 2, 0, 2, 3]);
    sg.setAttribute('aLamp', new THREE.InstancedBufferAttribute(splat, 4));
    sg.setAttribute('aLampB', new THREE.InstancedBufferAttribute(splatB, 2));
    sg.instanceCount = n;
    const sm = new THREE.ShaderMaterial({
      vertexShader: LAMP_SPLAT_VERT,
      fragmentShader: LAMP_SPLAT_FRAG,
      uniforms: this.splatU,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    const splatMesh = new THREE.Mesh(sg, sm);
    splatMesh.frustumCulled = false;
    this.splatScene.add(splatMesh);

    // --- columns and lanterns near the viewer -------------------------------------------------------
    const frag = lampPostFrag(SHADOW_PARS);
    for (let k = 0; k < LAMP_TYPES.length; k++) {
      const t = LAMP_TYPES[k];
      const model = lampModel(t);
      if (!model) continue;
      const g = model.geometry();
      const inst = new THREE.InstancedBufferAttribute(new Float32Array(4 * 64), 4);
      inst.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aInst', inst);
      g.instanceCount = 0;
      const glow = new THREE.Vector4();
      const mat = new THREE.ShaderMaterial({
        vertexShader: LAMP_POST_VERT,
        fragmentShader: frag,
        uniforms: {
          uKeyDir: G.uKeyDir,
          uKeyColor: G.uKeyColor,
          uAmbientSky: G.uAmbientSky,
          uAmbientGround: G.uAmbientGround,
          uCurvature: G.uCurvature,
          uSkyLUT: G.uSkyLUT,
          uSkyLutSize: G.uSkyLutSize,
          uSkyScale: G.uSkyScale,
          uCameraHeightKm: G.uCameraHeightKm,
          uFogRayleigh: G.uFogRayleigh,
          uFogMie: G.uFogMie,
          uCamY: { value: 0 },
          uOriginRel: this.postOriginRel,
          uRange: this.postRange,
          uSteel: { value: new THREE.Vector3(...t.steel) },
          uGlow: { value: glow },
          ...shadows.uniforms,
        },
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.posts.push({ type: k, mesh, inst, glow });
    }

    // --- all of them, as points of light ---------------------------------------------------------------
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(far, 3));
    pg.setAttribute('aType', new THREE.BufferAttribute(farType, 1));
    this.pointU = {
      uOriginRel: { value: new THREE.Vector3() },
      uCurvature: G.uCurvature,
      uCamY: { value: 0 },
      uPixel: { value: 800 },
      uGain: { value: 0 },
      uTypeC: { value: C },
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
    };
    const pm = new THREE.ShaderMaterial({
      vertexShader: LAMP_POINT_VERT,
      fragmentShader: LAMP_POINT_FRAG,
      uniforms: this.pointU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(pg, pm);
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
    // after the sea, which is drawn in the same pass: a harbour light shows against the water
    this.points.layers.set(LAYER_SEE_THROUGH);
    this.points.renderOrder = 10;
    this.points.visible = false;
    this.group.add(this.points);

    this.setQuality(app.quality);
  }

  static async create(app: App, baseUrl: string, shadows: ShadowField): Promise<StreetLights | null> {
    const res = await fetchRetry(`${baseUrl}lights.bin`).catch(() => null);
    if (!res || !res.ok) return null;
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength < 8 || new TextDecoder().decode(bytes.slice(0, 4)) !== 'JLT1') return null;
    const n = new DataView(bytes).getUint32(4, true);
    if (bytes.byteLength < 8 + n * 16) return null;
    return new StreetLights(app, bytes, shadows);
  }

  setQuality(q: Quality): void {
    const low = q.name === 'low';
    const nearSize = low ? 512 : 1024;
    this.nearCell = low ? 1.5 : 1;
    const farSize = low ? 256 : 512;
    this.farCell = low ? 24 : 16;
    this.range = low ? 260 : q.name === 'medium' ? 420 : q.name === 'high' ? 600 : 800;
    this.postRange.value.set(this.range * 0.85, 1 / (this.range * 0.15));
    this.postOrigin.set(1e9, 0, 1e9);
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
    if (nearSize !== this.nearSize || farSize !== this.farSize) {
      this.nearSize = nearSize;
      this.farSize = farSize;
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(nearSize + farSize, nearSize, opts);
      this.rt.scissorTest = true;
      this.roofRT?.dispose();
      this.roofRT = new THREE.WebGLRenderTarget(nearSize, nearSize, { ...opts, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    }
    this.nearCentre.set(1e9, 1e9);
    this.farCentre.set(1e9, 1e9);
    LAMP_UNIFORMS.uLampMap.value = this.rt.texture;
    LAMP_UNIFORMS.uLampAtlas.value.set(nearSize / (nearSize + farSize), farSize / (nearSize + farSize), farSize / nearSize, 0);
  }

  update(app: App): void {
    this.frame++;
    const cam = app.camera.position;
    const on = this.enabled ? lampsOn(app.sky.state.sun.altitude) : 0;
    this.on = on;
    const perLux = app.exposure / LUX_PER_UNIT;

    // the maps follow the viewer in strides
    const nspan = this.nearSize * this.nearCell;
    const fspan = this.farSize * this.farCell;
    if (on > 0) {
      const now = performance.now();
      const moved = Math.abs(cam.x - this.nearCentre.x) > nspan / 8 || Math.abs(cam.z - this.nearCentre.y) > nspan / 8;
      // (buildings streaming in change what stands in the light)
      if (moved || (this.builtChanges !== this.shadows.changes && now - this.lastNear > 300)) {
        if (moved) {
          const stride = nspan / 16;
          this.nearCentre.set(Math.round(cam.x / stride) * stride, Math.round(cam.z / stride) * stride);
        }
        this.shadows.drawRoofs(this.roofRT, this.nearCentre.x, this.nearCentre.y, nspan);
        this.splatU.uRoofs.value = this.roofRT.texture;
        this.splatU.uRoofsOn.value = 1;
        this.drawField(0, this.nearSize, this.nearCentre, nspan, this.nearCell);
        this.splatU.uRoofsOn.value = 0;
        this.builtChanges = this.shadows.changes;
        this.lastNear = now;
      }
      if (Math.abs(cam.x - this.farCentre.x) > fspan / 8 || Math.abs(cam.z - this.farCentre.y) > fspan / 8) {
        const stride = fspan / 16;
        this.farCentre.set(Math.round(cam.x / stride) * stride, Math.round(cam.z / stride) * stride);
        this.drawField(this.nearSize, this.farSize, this.farCentre, fspan, this.farCell);
      }
    }
    LAMP_UNIFORMS.uLampNearRect.value.set(this.nearCentre.x - nspan / 2 - cam.x, this.nearCentre.y - nspan / 2 - cam.z, 1 / nspan, on * perLux);
    LAMP_UNIFORMS.uLampFarRect.value.set(this.farCentre.x - fspan / 2 - cam.x, this.farCentre.y - fspan / 2 - cam.z, 1 / fspan, G.uShopsLit.value * perLux);

    // columns: the set is chosen again when the viewer has walked a way
    if (Math.hypot(cam.x - this.postOrigin.x, cam.z - this.postOrigin.z) > 60) this.choosePosts(cam);
    this.postOriginRel.value.set(this.postOrigin.x - cam.x, -cam.y, this.postOrigin.z - cam.z);
    for (const p of this.posts) {
      const t = LAMP_TYPES[p.type];
      (p.mesh.material as THREE.ShaderMaterial).uniforms.uCamY.value = cam.y;
      // the lantern's own brightness, held below what the tone curve can tell from white
      const l = Math.min((t.flux / (Math.PI * t.lens)) * perLux, 40);
      p.glow.set(t.colour[0] * l, t.colour[1] * l, t.colour[2] * l, on);
    }

    // points
    this.points.visible = on > 0;
    if (on > 0) {
      this.pointU.uOriginRel.value.set(-cam.x, -cam.y, -cam.z);
      this.pointU.uCamY.value = cam.y;
      const h = app.post.sceneRT ? app.post.sceneRT.height : 720;
      this.pointU.uPixel.value = h / (2 * Math.tan((app.camera.fov * Math.PI) / 360));
      this.pointU.uGain.value = on * perLux;
    }

    if (this.frame % 20 === 1) {
      // what the lamps throw on the ground around the viewer, for the first guess at the exposure
      let sum = 0;
      for (let k = 0; k < 9; k++) {
        const a = (k * Math.PI) / 4;
        const r = k === 8 ? 0 : 9;
        sum += this.luxAt(cam.x + Math.sin(a) * r, cam.z + Math.cos(a) * r);
      }
      this.lampLux = sum / 9;
      app.sky.lampLux = this.enabled ? this.lampLux : 0;
    }
  }

  /** Light of the lamps on level ground at a point (lux), as if they were lit. */
  luxAt(x: number, z: number): number {
    let e = 0;
    const L = this.lamps;
    for (let i = 0; i < this.n; i++) {
      const dx = x - L[i * 3];
      const dz = z - L[i * 3 + 2];
      if (dx > 45 || dx < -45 || dz > 45 || dz < -45) continue;
      const t = LAMP_TYPES[this.kinds[i]];
      if (t.horizon <= 0) continue; // (not a lamp)
      const s = Math.sin(this.headings[i]);
      const c = Math.cos(this.headings[i]);
      const u = (dx * c - dz * s) / (t.along * t.height);
      const v = (dx * s + dz * c - t.throw * t.height) / (t.across * t.height);
      e += (t.flux / (2 * Math.PI * t.height * t.height * t.along * t.across)) * Math.pow(1 + u * u + v * v, -1.5);
    }
    return e;
  }

  /** Draw one of the maps into its square of the texture: `size` cells a side, its left edge at `x0`. */
  private drawField(x0: number, size: number, centre: THREE.Vector2, span: number, cell: number): void {
    const r = this.app.renderer;
    const prev = r.getRenderTarget();
    (this.splatU.uField.value as THREE.Vector3).set(centre.x, centre.y, 2 / span);
    this.splatU.uCell.value = cell;
    this.splatU.uSpan.value = span;
    r.getClearColor(this.clear);
    const alpha = r.getClearAlpha();
    const target = this.rt;
    target.viewport.set(x0, 0, size, size);
    target.scissor.set(x0, 0, size, size);
    r.setRenderTarget(target);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(this.splatScene, this.cam);
    r.setClearColor(this.clear, alpha);
    r.setRenderTarget(prev);
  }

  private choosePosts(cam: THREE.Vector3): void {
    this.postOrigin.set(Math.round(cam.x), 0, Math.round(cam.z));
    const reach = this.range + 60;
    const lists: number[][] = LAMP_TYPES.map(() => []);
    const L = this.lamps;
    for (let i = 0; i < this.n; i++) {
      const dx = L[i * 3] - cam.x;
      const dz = L[i * 3 + 2] - cam.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      lists[this.kinds[i]].push(i);
    }
    let total = 0;
    for (const p of this.posts) {
      const list = lists[p.type];
      const g = p.mesh.geometry as THREE.InstancedBufferGeometry;
      if (list.length * 4 > p.inst.array.length) {
        const bigger = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(list.length, 64) * 8), 4);
        bigger.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('aInst', bigger);
        p.inst = bigger;
      }
      const a = p.inst.array as Float32Array;
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        a[k * 4] = L[i * 3] - this.postOrigin.x;
        a[k * 4 + 1] = L[i * 3 + 1];
        a[k * 4 + 2] = L[i * 3 + 2] - this.postOrigin.z;
        a[k * 4 + 3] = this.headings[i];
      }
      p.inst.needsUpdate = true;
      g.instanceCount = list.length;
      p.mesh.visible = list.length > 0;
      total += list.length;
    }
    this.stats.posts = total;
  }
}
