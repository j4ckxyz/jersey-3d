import * as THREE from 'three';
import { G } from '../core/globals';
import type { App, WorldModule } from '../core/App';
import { jerseyParts } from '../core/WorldClock';
import type { Quality } from '../core/quality';
import type { MaterialLibrary } from '../materials/MaterialLibrary';
import type { ShadowField } from '../shadow/ShadowField';
import { ROOT_SIZE, WORLD_X0, WORLD_Z0, type TerrainData } from '../terrain/TerrainData';
import { FS_VERT } from '../util/fullscreen';
import { FoliageLibrary } from './FoliageLibrary';
import { BAKE_DOWN_FRAG, IMP_AZIMUTHS, IMP_ELEVATIONS, IMP_ELEVATION_STEP, IMPOSTOR_FRAG, IMPOSTOR_VERT, MAX_MODELS, TREE_FRAG, TREE_VERT } from './tree.glsl';
import { TREE_SPECS, buildTree, type TreeMesh, type TreeModel } from './treeGen';
import { fetchRetry } from '../util/net';

/** trees/meta.json (pipeline/build_canopy.py) */
interface TreesMeta {
  level: number;
  species: string[];
  heightUnit: number;
  radiusUnit: number;
  ground: { scale: number; offset: number };
  count: number;
  tiles: [number, number, number][];
  credit: string;
}

interface TreeTile {
  key: number;
  x0: number;
  z0: number;
  count: number;
  state: 'loading' | 'ready' | 'error';
  /** 8 floats per tree: x, height of the foot, z (x, z from the tile origin), turn, horizontal scale, vertical scale, seed, model */
  inst: Float32Array | null;
  mesh: THREE.Mesh | null;
  origin: THREE.Vector3 | null;
  occluder: THREE.Mesh | null;
  lastWanted: number;
}

interface Batch {
  mesh: THREE.Mesh;
  buffer: THREE.InstancedInterleavedBuffer;
  array: Float32Array;
  capacity: number;
  count: number;
}

/** what the deciduous trees are doing on a given day */
interface Season {
  bare: boolean;
  tint: [number, number, number];
}

const TILE_FLOATS = 8;

/** Leaf state by date: Jersey's trees flush in April, turn from mid October and are bare from early December. */
function seasonAt(ms: number): Season {
  const p = jerseyParts(ms);
  const doy = Math.floor((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 1)) / 86400000) + 1;
  if (doy < 98 || doy >= 340) return { bare: true, tint: [1, 1, 1] };
  const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const summer = [1, 1, 1];
  if (doy < 150) return { bare: false, tint: mix([1.35, 1.3, 0.75], summer, (doy - 98) / 52) };
  if (doy < 285) return { bare: false, tint: [1, 1, 1] };
  if (doy < 318) return { bare: false, tint: mix(summer, [2.3, 1.25, 0.5], (doy - 285) / 33) };
  return { bare: false, tint: mix([2.3, 1.25, 0.5], [2.0, 0.95, 0.45], (doy - 318) / 22) };
}

/**
 * Every tree on the island (480 000 of them, from the canopy-height survey: see
 * pipeline/build_canopy.py), drawn at whatever detail its distance deserves:
 *   - close by: a full mesh - trunk, limbs, twigs and a few hundred foliage cards;
 *   - middle distance: a lighter mesh of the same tree;
 *   - beyond: an impostor, one quad per tree showing a picture of the model taken from the
 *     nearest of 24 directions (the pictures are rendered here at start-up, and again when the
 *     season changes).
 * Trees arrive in 512 m tiles; each tile is one draw call of impostors, and the meshes around
 * the viewer are gathered into one instanced batch per model.
 */
export class Trees implements WorldModule {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, near: 0, mid: 0, far: 0 };
  /** 'date' follows the simulated date; 'summer' keeps the trees in full leaf */
  seasonMode: 'date' | 'summer' = 'date';

  private tiles = new Map<number, TreeTile>();
  private index = new Map<number, number>();
  private tileSize: number;
  private models: TreeModel[] = [];
  private byKind: number[][] = [];
  private near: Batch[] = [];
  private mid: Batch[] = [];
  private impA!: THREE.DataArrayTexture;
  private impN!: THREE.DataArrayTexture;
  private frameSize = 128;
  private frames: THREE.Vector4[] = [];
  private framesB: THREE.Vector4[] = [];
  private crowns: THREE.Vector4[] = [];
  private leafTint = new THREE.Vector3(1, 1, 1);
  private season: Season = { bare: false, tint: [1, 1, 1] };
  private bakedSeason = '';
  private seasonCheck = -1e9;
  private dNear = 30;
  private dMid = 100;
  private range = 3000;
  private frame = 0;
  private loading = 0;
  private selAt = new THREE.Vector3(1e9, 0, 1e9);
  private selDirty = true;
  private trunks: number[] = [];
  private shared: Record<string, THREE.IUniform>;
  private nearOrigin = new THREE.Vector3();
  private uNearOrigin = { value: new THREE.Vector3() };
  private uLodNear = { value: new THREE.Vector4() };
  private uLodMid = { value: new THREE.Vector4() };
  private uLodFar = { value: new THREE.Vector4() };
  private uCamY = { value: 0 };
  private impostorMat: THREE.ShaderMaterial;
  private occluderMat: THREE.ShaderMaterial;
  private quad: THREE.BufferGeometry;
  private sphere = new THREE.Sphere();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();

  private constructor(
    private app: App,
    private data: TerrainData,
    private meta: TreesMeta,
    private library: MaterialLibrary,
    private foliage: FoliageLibrary,
    private shadows: ShadowField,
  ) {
    this.group.name = 'trees';
    this.tileSize = ROOT_SIZE / 2 ** meta.level;
    for (const [tx, ty, n] of meta.tiles) this.index.set(ty * 4096 + tx, n);

    // --- models --------------------------------------------------------------------------------
    this.models = TREE_SPECS.slice(0, MAX_MODELS).map(buildTree);
    this.byKind = meta.species.map(() => []);
    this.models.forEach((m, i) => this.byKind[m.spec.kind]?.push(i));
    this.byKind.forEach((list) => list.sort((a, b) => this.models[a].radius / this.models[a].height - this.models[b].radius / this.models[b].height));
    for (let i = 0; i < MAX_MODELS; i++) {
      this.frames.push(new THREE.Vector4(1, 1, 1, 1));
      this.framesB.push(new THREE.Vector4(1, 1, 0, 0));
      this.crowns.push(new THREE.Vector4(1, 1, 0.5, 1));
    }
    this.models.forEach((m, i) => {
      const cy = m.height / 2;
      const p = m.near.position;
      const half = [0, 0, 0];
      for (let v = 0; v < p.length; v += 3) {
        const rad = Math.hypot(p[v], p[v + 2]);
        const dy = Math.abs(Math.max(p[v + 1], 0) - cy);
        for (let e = 0; e < IMP_ELEVATIONS; e++) {
          const el = e * IMP_ELEVATION_STEP;
          half[e] = Math.max(half[e], dy * Math.cos(el) + rad * Math.sin(el));
        }
      }
      this.frames[i].set(m.radius * 1.02, half[0] * 1.02, half[1] * 1.02, half[2] * 1.02);
      this.framesB[i].set(cy, m.spec.radius, 0, 0);
    });

    this.shared = {
      uKeyDir: G.uKeyDir,
      uKeyColor: G.uKeyColor,
      uAmbientSky: G.uAmbientSky,
      uAmbientGround: G.uAmbientGround,
      uCurvature: G.uCurvature,
      uTime: G.uTime,
      uWind: G.uWind,
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
      uCamY: this.uCamY,
      uFoliage: { value: foliage.texture },
      uMatA: { value: library.albedo },
      uMatN: { value: library.normal },
      uBarkLayer: { value: library.layer('bark') },
      ...shadows.uniforms,
    };

    // --- impostor atlas ------------------------------------------------------------------------
    const mk = (): THREE.DataArrayTexture => {
      const t = new THREE.DataArrayTexture(null, this.frameSize * IMP_AZIMUTHS, this.frameSize * IMP_ELEVATIONS, this.models.length);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.source.dataReady = false;
      t.needsUpdate = true;
      app.renderer.initTexture(t);
      return t;
    };
    this.impA = mk();
    this.impN = mk();

    this.quad = new THREE.BufferGeometry();
    this.quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.quad.setIndex([0, 1, 2, 0, 2, 3]);

    this.impostorMat = new THREE.ShaderMaterial({
      vertexShader: IMPOSTOR_VERT,
      fragmentShader: IMPOSTOR_FRAG,
      uniforms: {
        ...this.shared,
        uOriginRel: { value: new THREE.Vector3() },
        uLod: this.uLodFar,
        uFrame: { value: this.frames },
        uFrameB: { value: this.framesB },
        uImpA: { value: this.impA },
        uImpN: { value: this.impN },
        uImpSize: { value: new THREE.Vector2(this.frameSize * IMP_AZIMUTHS, this.frameSize * IMP_ELEVATIONS) },
      },
      side: THREE.DoubleSide,
    });
    this.occluderMat = new THREE.ShaderMaterial({
      vertexShader: CROWN_OCC_VERT,
      fragmentShader: CROWN_OCC_FRAG,
      uniforms: { ...shadows.occUniforms, uTileOrigin: { value: new THREE.Vector2() }, uCrown: { value: this.crowns }, uMinRadius: { value: 2.6 } },
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });

    // --- mesh batches ----------------------------------------------------------------------------
    this.models.forEach((m, i) => {
      this.near.push(this.makeBatch(m, i, m.near, 96, this.uLodNear));
      this.mid.push(this.makeBatch(m, i, m.mid, 1400, this.uLodMid));
    });
    this.setQuality(app.quality);
  }

  static async create(app: App, data: TerrainData, library: MaterialLibrary, shadows: ShadowField): Promise<Trees | null> {
    const res = await fetchRetry(`${data.baseUrl}trees/meta.json`).catch(() => null);
    if (!res || !res.ok) return null;
    const meta = (await res.json()) as TreesMeta;
    const q = app.quality;
    const foliage = await FoliageLibrary.load(app.renderer, data.workers, `${import.meta.env.BASE_URL}assets/gen/foliage/`, q.name === 'high' || q.name === 'ultra' ? 1024 : 512, Math.min(4, q.anisotropy));
    return new Trees(app, data, meta, library, foliage, shadows);
  }

  setQuality(q: Quality): void {
    const k = q.treeDistance;
    this.dNear = 38 * k;
    this.dMid = 125 * k;
    this.range = 3800 * k;
    const bandNear = this.dNear * 0.16;
    const bandMid = this.dMid * 0.14;
    this.uLodNear.value.set(0, 0, this.dNear - bandNear, 1 / bandNear);
    this.uLodMid.value.set(this.dNear - bandNear, 1 / bandNear, this.dMid - bandMid, 1 / bandMid);
    this.uLodFar.value.set(this.dMid - bandMid, 1 / bandMid, this.range * 0.85, 1 / (this.range * 0.15));
    this.selDirty = true;
  }

  idle(): boolean {
    return this.loading === 0 && this.foliage.pending === 0 && this.bakedSeason !== '';
  }

  /** Keep a walker out of the trunks around them. */
  collide(x: number, z: number, _y: number, r: number, out: THREE.Vector2): void {
    const t = this.trunks;
    for (let i = 0; i < t.length; i += 3) {
      const dx = x - t[i];
      const dz = z - t[i + 1];
      const min = t[i + 2] + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = t[i] + (dx / d) * min;
        z = t[i + 1] + (dz / d) * min;
      }
    }
    out.set(x, z);
  }

  update(app: App): void {
    this.frame++;
    const cam = app.camera.position;
    this.uCamY.value = cam.y;

    // season
    const now = performance.now();
    if (now - this.seasonCheck > 1000 && this.foliage.pending === 0) {
      this.seasonCheck = now;
      const s = this.seasonMode === 'summer' ? { bare: false, tint: [1, 1, 1] as [number, number, number] } : seasonAt(app.clock.ms);
      const sig = `${s.bare}|${s.tint.map((v) => v.toFixed(2)).join(',')}`;
      if (sig !== this.bakedSeason) {
        this.season = s;
        this.applySeason();
        this.bake();
        this.bakedSeason = sig;
        this.shadows.touch();
      }
    }

    // tiles
    if (this.frame % 6 === 1) this.stream(cam);
    this.pv.multiplyMatrices(app.camera.projectionMatrix, app.camera.matrixWorldInverse);
    const reversed = (app.camera as unknown as { reversedDepth?: boolean }).reversedDepth === true;
    this.frustum.setFromProjectionMatrix(this.pv, THREE.WebGLCoordinateSystem, reversed);
    let far = 0;
    const ts = this.tileSize;
    for (const t of this.tiles.values()) {
      if (!t.mesh || !t.origin) continue;
      const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + ts));
      const dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + ts));
      const d = Math.hypot(dx, dz);
      this.sphere.center.set(t.x0 + ts / 2, 60, t.z0 + ts / 2);
      this.sphere.radius = ts * 0.75 + 80;
      const vis = d < this.range && this.bakedSeason !== '' && this.frustum.intersectsSphere(this.sphere);
      t.mesh.visible = vis;
      if (!vis) continue;
      t.origin.set(t.x0 - cam.x, -cam.y, t.z0 - cam.z);
      // the tallest trees come first in a tile: far away, the small ones are left out
      const keep = d < 1200 ? 1 : 1 - 0.45 * Math.min(1, (d - 1200) / Math.max(1, this.range - 1200));
      const n = Math.max(1, Math.round(t.count * keep));
      (t.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
      far += n;
    }
    this.stats.far = far;
    this.stats.tiles = this.tiles.size;

    // meshes round the viewer
    if (this.selDirty || this.selAt.distanceToSquared(cam) > 4) this.select(cam);
    this.uNearOrigin.value.set(this.nearOrigin.x - cam.x, -cam.y, this.nearOrigin.z - cam.z);
  }

  // ---------------------------------------------------------------------------------------------

  private makeBatch(model: TreeModel, index: number, mesh: TreeMesh, capacity: number, lod: THREE.IUniform): Batch {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
    g.setAttribute('aData', new THREE.BufferAttribute(mesh.data, 4, true));
    g.setIndex(new THREE.BufferAttribute(mesh.index, 1));
    const array = new Float32Array(capacity * TILE_FLOATS);
    const buffer = new THREE.InstancedInterleavedBuffer(array, TILE_FLOATS);
    buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst0', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    g.setAttribute('aInst1', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: TREE_VERT,
      fragmentShader: TREE_FRAG,
      uniforms: {
        ...this.shared,
        uOriginRel: this.uNearOrigin,
        uLod: lod,
        uLeafLayer: { value: this.foliage.layer(model.spec.foliage) },
        uLeafTint: { value: new THREE.Vector3(...model.spec.tint) },
        uBarkTint: { value: new THREE.Vector3(...model.spec.bark) },
      },
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.name = `tree:${model.spec.name}:${index}`;
    this.group.add(m);
    return { mesh: m, buffer, array, capacity, count: 0 };
  }

  /** Foliage layers and colours for the season in force. */
  private applySeason(): void {
    const s = this.season;
    this.models.forEach((m, i) => {
      const deciduous = !!m.spec.foliageBare;
      const bare = deciduous && s.bare;
      const layer = this.foliage.layer(bare ? m.spec.foliageBare! : m.spec.foliage);
      const tint = deciduous && !bare ? s.tint : [1, 1, 1];
      for (const b of [this.near[i], this.mid[i]]) {
        const u = (b.mesh.material as THREE.ShaderMaterial).uniforms;
        u.uLeafLayer.value = layer;
        (u.uLeafTint.value as THREE.Vector3).set(m.spec.tint[0] * tint[0], m.spec.tint[1] * tint[1], m.spec.tint[2] * tint[2]);
      }
      // what the crown stops of the sun: bare twigs let most of it through
      const rim = m.spec.crownBase + (1 - m.spec.crownBase) * 0.35;
      this.crowns[i].set(m.height, m.spec.radius, rim, bare ? 0.36 : m.spec.kind === 3 ? 0.72 : 0.8);
    });
  }

  /** Render every model from 24 directions into the impostor atlas. */
  private bake(): void {
    const r = this.app.renderer;
    const gl = r.getContext() as WebGL2RenderingContext;
    const F = this.frameSize;
    const ss = this.app.quality.name === 'low' ? 2 : 3;
    const W = F * IMP_AZIMUTHS;
    const H = F * IMP_ELEVATIONS;
    const big = (depth: boolean): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(W * ss, H * ss, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: depth, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
    const rtA = big(true);
    const rtN = big(true);
    const rtDown = new THREE.WebGLRenderTarget(W, H, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    const scene = new THREE.Scene();
    const down = new THREE.ShaderMaterial({
      vertexShader: FS_VERT,
      fragmentShader: BAKE_DOWN_FRAG,
      uniforms: { tSrc: { value: null }, tCover: { value: rtA.texture }, uTexel: { value: new THREE.Vector2(1 / (W * ss), 1 / (H * ss)) }, uFill: { value: new THREE.Vector4() }, uBake: { value: 0 }, uTaps: { value: ss } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const downMesh = new THREE.Mesh(tri, down);
    downMesh.frustumCulled = false;
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const prevTarget = r.getRenderTarget();
    const prevColor = new THREE.Color();
    r.getClearColor(prevColor);
    const prevAlpha = r.getClearAlpha();

    this.models.forEach((m, i) => {
      const src = this.near[i];
      const su = (src.mesh.material as THREE.ShaderMaterial).uniforms;
      const g = new THREE.BufferGeometry();
      const sg = src.mesh.geometry;
      for (const name of ['position', 'normal', 'uv', 'aData']) g.setAttribute(name, sg.getAttribute(name));
      g.setIndex(sg.getIndex());
      const mat = new THREE.ShaderMaterial({
        vertexShader: TREE_VERT,
        fragmentShader: TREE_FRAG,
        defines: { BAKE: 1 },
        uniforms: { uFoliage: this.shared.uFoliage, uMatA: this.shared.uMatA, uMatN: this.shared.uMatN, uBarkLayer: this.shared.uBarkLayer, uLeafLayer: su.uLeafLayer, uLeafTint: su.uLeafTint, uBarkTint: su.uBarkTint, uBake: { value: 0 } },
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);

      const fr = this.frames[i];
      const cy = this.framesB[i].x;
      const leaf = this.foliage.kinds.get(m.spec.foliageBare && this.season.bare ? m.spec.foliageBare : m.spec.foliage);
      const lt = su.uLeafTint.value as THREE.Vector3;
      const mean = leaf ? [leaf.mean[0] * lt.x, leaf.mean[1] * lt.y, leaf.mean[2] * lt.z] : [0.05, 0.08, 0.03];
      for (let mode = 0; mode < 2; mode++) {
        const rt = mode ? rtN : rtA;
        mat.uniforms.uBake.value = mode;
        rt.scissorTest = false;
        rt.viewport.set(0, 0, W * ss, H * ss);
        r.setRenderTarget(rt);
        r.setClearColor(0x000000, 0);
        r.clear(true, true, false);
        for (let e = 0; e < IMP_ELEVATIONS; e++) {
          const halfH = e === 0 ? fr.y : e === 1 ? fr.z : fr.w;
          const E = e * IMP_ELEVATION_STEP;
          for (let a = 0; a < IMP_AZIMUTHS; a++) {
            const A = (a * Math.PI * 2) / IMP_AZIMUTHS;
            cam.left = -fr.x;
            cam.right = fr.x;
            cam.top = halfH;
            cam.bottom = -halfH;
            cam.position.set(Math.sin(A) * Math.cos(E) * 150, cy + Math.sin(E) * 150, Math.cos(A) * Math.cos(E) * 150);
            cam.up.set(0, 1, 0);
            cam.lookAt(0, cy, 0);
            cam.updateProjectionMatrix();
            cam.updateMatrixWorld(true);
            rt.viewport.set(a * F * ss, e * F * ss, F * ss, F * ss);
            rt.scissor.set(a * F * ss, e * F * ss, F * ss, F * ss);
            rt.scissorTest = true;
            r.setRenderTarget(rt);
            r.render(scene, cam);
          }
        }
        // average down into the atlas layer
        down.uniforms.tSrc.value = rt.texture;
        down.uniforms.uBake.value = mode;
        if (mode === 0) (down.uniforms.uFill.value as THREE.Vector4).set(Math.sqrt(mean[0]), Math.sqrt(mean[1]), Math.sqrt(mean[2]), 0);
        else (down.uniforms.uFill.value as THREE.Vector4).set(0.5, 1, 0.5, 1);
        r.setRenderTarget(rtDown);
        r.render(downMesh, flat);
        const tex = mode ? this.impN : this.impA;
        const handle = (r.properties.get(tex) as { __webglTexture: WebGLTexture }).__webglTexture;
        r.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
        gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 0, 0, W, H);
      }
      scene.remove(mesh);
      g.dispose();
      mat.dispose();
    });
    for (const tex of [this.impA, this.impN]) {
      const handle = (r.properties.get(tex) as { __webglTexture: WebGLTexture }).__webglTexture;
      r.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    r.setRenderTarget(prevTarget);
    r.setClearColor(prevColor, prevAlpha);
    rtA.dispose();
    rtN.dispose();
    rtDown.dispose();
    down.dispose();
    tri.dispose();
  }

  /** Ask for the tiles in range, drop the ones left behind. */
  private stream(cam: THREE.Vector3): void {
    const ts = this.tileSize;
    const reach = this.range + ts * 0.5;
    const tx0 = Math.floor((cam.x - reach - WORLD_X0) / ts);
    const tx1 = Math.floor((cam.x + reach - WORLD_X0) / ts);
    const ty0 = Math.floor((cam.z - reach - WORLD_Z0) / ts);
    const ty1 = Math.floor((cam.z + reach - WORLD_Z0) / ts);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const key = ty * 4096 + tx;
        const n = this.index.get(key);
        if (!n) continue;
        const x0 = WORLD_X0 + tx * ts;
        const z0 = WORLD_Z0 + ty * ts;
        const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + ts));
        const dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + ts));
        if (Math.hypot(dx, dz) > this.range) continue;
        let t = this.tiles.get(key);
        if (!t) {
          t = { key, x0, z0, count: 0, state: 'loading', inst: null, mesh: null, origin: null, occluder: null, lastWanted: this.frame };
          this.tiles.set(key, t);
          this.load(t, tx, ty);
        }
        t.lastWanted = this.frame;
      }
    }
    for (const [key, t] of this.tiles) {
      if (t.state === 'loading' || this.frame - t.lastWanted < 240) continue;
      if (t.mesh) {
        this.group.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
      }
      if (t.occluder) {
        this.shadows.occluders.remove(t.occluder);
        (t.occluder.material as THREE.Material).dispose();
      }
      this.tiles.delete(key);
      this.selDirty = true;
    }
  }

  private load(t: TreeTile, tx: number, ty: number): void {
    this.loading++;
    const ts = this.tileSize;
    const cx = t.x0 + ts / 2;
    const cz = t.z0 + ts / 2;
    const priority = (): number => Math.hypot(cx - this.data.camX, cz - this.data.camZ) * 0.5 + 60;
    void this.data.workers
      .request(`${this.data.baseUrl}trees/${tx}_${ty}.bin`, 'bytes', priority)
      .then((r) => {
        const bytes = r.data as Uint8Array | undefined;
        if (!r.ok || !bytes || bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'JTR2') throw new Error(r.error ?? 'not a tree tile');
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const n = dv.getUint32(4, true);
        const m = this.meta;
        let o = 8;
        const xs = o;
        o += n * 2;
        const zs = o;
        o += n * 2;
        const gs = o;
        o += n * 2;
        const hs = o;
        o += n;
        const rs = o;
        o += n;
        const ks = o;
        o += n;
        const ss = o;
        const inst = new Float32Array(n * TILE_FLOATS);
        for (let i = 0; i < n; i++) {
          const h = bytes[hs + i] * m.heightUnit;
          const rad = bytes[rs + i] * m.radiusUnit;
          const kind = Math.min(bytes[ks + i], this.byKind.length - 1);
          const seed = bytes[ss + i] / 255;
          // the model of this kind whose proportions are closest; the seed picks between the two best
          const list = this.byKind[kind].length ? this.byKind[kind] : this.byKind[0];
          const aspect = rad / h;
          let best = 0;
          for (let j = 1; j < list.length; j++) {
            const mj = this.models[list[j]];
            const mb = this.models[list[best]];
            if (Math.abs(mj.radius / mj.height - aspect) < Math.abs(mb.radius / mb.height - aspect)) best = j;
          }
          const alt = Math.min(list.length - 1, Math.max(0, best + (seed * 3.999 < 2 ? 0 : seed * 3.999 < 3 ? 1 : -1)));
          const mi = list[alt];
          const model = this.models[mi];
          const sy = h / model.height;
          const sx = Math.min(sy * 1.45, Math.max(sy * 0.7, rad / model.radius));
          const k = i * TILE_FLOATS;
          inst[k] = (dv.getUint16(xs + i * 2, true) / 65535) * ts;
          inst[k + 1] = dv.getUint16(gs + i * 2, true) * m.ground.scale + m.ground.offset;
          inst[k + 2] = (dv.getUint16(zs + i * 2, true) / 65535) * ts;
          inst[k + 3] = seed * 97.13;
          inst[k + 4] = sx;
          inst[k + 5] = sy;
          inst[k + 6] = seed;
          inst[k + 7] = mi;
        }
        this.install(t, inst, n);
      })
      .catch((err) => {
        console.warn('tree tile failed', tx, ty, err);
        t.state = 'error';
      })
      .finally(() => {
        this.loading--;
      });
  }

  /** Debugging: stand one tree of every model in a row starting at a world position (design size, summer or season in force). */
  showcase(x: number, z: number, spacing = 16): void {
    const n = this.models.length;
    const inst = new Float32Array(n * TILE_FLOATS);
    for (let i = 0; i < n; i++) {
      const k = i * TILE_FLOATS;
      inst[k] = 0;
      inst[k + 2] = i * spacing;
      inst[k + 1] = this.data.heightAt(x, z + i * spacing) ?? 0;
      inst[k + 3] = 0.6;
      inst[k + 4] = 1;
      inst[k + 5] = 1;
      inst[k + 6] = 0.37;
      inst[k + 7] = i;
    }
    const t: TreeTile = { key: -1 - this.tiles.size, x0: x, z0: z, count: 0, state: 'loading', inst: null, mesh: null, origin: null, occluder: null, lastWanted: 1e12 };
    this.tiles.set(t.key, t);
    this.install(t, inst, n);
  }

  private install(t: TreeTile, inst: Float32Array, n: number): void {
    const ts = this.tileSize;
    t.inst = inst;
    t.count = n;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', this.quad.getAttribute('position'));
    g.setIndex(this.quad.getIndex());
    const buf = new THREE.InstancedInterleavedBuffer(inst, TILE_FLOATS);
    g.setAttribute('aInst0', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    g.setAttribute('aInst1', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    g.instanceCount = n;
    // one material per tile (its own origin), all sharing the other uniforms and one program
    t.origin = new THREE.Vector3();
    const mat = new THREE.ShaderMaterial({
      vertexShader: IMPOSTOR_VERT,
      fragmentShader: IMPOSTOR_FRAG,
      uniforms: { ...this.impostorMat.uniforms, uOriginRel: { value: t.origin } },
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);
    t.mesh = mesh;

    const om = new THREE.ShaderMaterial({
      vertexShader: CROWN_OCC_VERT,
      fragmentShader: CROWN_OCC_FRAG,
      uniforms: { ...this.occluderMat.uniforms, uTileOrigin: { value: new THREE.Vector2(t.x0, t.z0) } },
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    const occ = new THREE.Mesh(g, om);
    occ.frustumCulled = false;
    occ.userData.rect = [t.x0 - 12, t.z0 - 12, t.x0 + ts + 12, t.z0 + ts + 12];
    this.shadows.occluders.add(occ);
    t.occluder = occ;
    t.state = 'ready';
    this.selDirty = true;
    this.shadows.touch();
  }

  private put(b: Batch, a: Float32Array, k: number, x: number, z: number, crown: number): void {
    if (b.count >= b.capacity) return;
    const o = b.count++ * TILE_FLOATS;
    b.array[o] = x;
    b.array[o + 1] = a[k + 1];
    b.array[o + 2] = z;
    b.array[o + 3] = a[k + 3];
    b.array[o + 4] = a[k + 4];
    b.array[o + 5] = a[k + 5];
    b.array[o + 6] = a[k + 6];
    b.array[o + 7] = crown;
  }

  /** Gather the trees near enough to be drawn as meshes into the instanced batches. */
  private select(cam: THREE.Vector3): void {
    this.selDirty = false;
    this.selAt.copy(cam);
    const margin = 6;
    const ox = Math.floor(cam.x);
    const oz = Math.floor(cam.z);
    this.nearOrigin.set(ox, 0, oz);
    for (const b of this.near) b.count = 0;
    for (const b of this.mid) b.count = 0;
    this.trunks.length = 0;
    const ts = this.tileSize;
    const reach = this.dMid + margin;
    const nearMax = this.dNear + margin;
    const midMin = this.uLodMid.value.x - margin;
    for (const t of this.tiles.values()) {
      if (!t.inst) continue;
      const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + ts));
      const dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + ts));
      if (dx * dx + dz * dz > reach * reach) continue;
      const a = t.inst;
      for (let i = 0; i < t.count; i++) {
        const k = i * TILE_FLOATS;
        const x = t.x0 + a[k];
        const z = t.z0 + a[k + 2];
        const ex = x - cam.x;
        const ey = a[k + 1] - cam.y;
        const ez = z - cam.z;
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 > reach * reach) continue;
        const d = Math.sqrt(d2);
        const mi = a[k + 7];
        const model = this.models[mi];
        if (d < nearMax) this.put(this.near[mi], a, k, x - ox, z - oz, model.spec.radius * a[k + 4]);
        if (d > midMin) this.put(this.mid[mi], a, k, x - ox, z - oz, model.spec.radius * a[k + 4]);
        if (ex * ex + ez * ez < 15 * 15) this.trunks.push(x, z, model.trunkRadius * a[k + 4]);
      }
    }
    let nn = 0;
    let nm = 0;
    for (const list of [this.near, this.mid]) {
      for (const b of list) {
        (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = b.count;
        b.mesh.visible = b.count > 0 && this.bakedSeason !== '';
        if (b.count) {
          b.buffer.clearUpdateRanges();
          b.buffer.addUpdateRange(0, b.count * TILE_FLOATS);
          b.buffer.needsUpdate = true;
        }
        if (list === this.near) nn += b.count;
        else nm += b.count;
      }
    }
    this.stats.near = nn;
    this.stats.mid = nm;
  }
}

/**
 * What a tree casts: its crown as a rounded solid, drawn from above into the occluder map of
 * the shadow field (red: height, green: how much light passes, blue / alpha: canopy overhead).
 */
const CROWN_OCC_VERT = /* glsl */ `
#define NMODEL ${MAX_MODELS}
attribute vec4 aInst0;
attribute vec4 aInst1;
uniform vec2 uTileOrigin;
uniform vec3 uOcc;
uniform float uOccBase;
uniform float uMinRadius;
uniform vec4 uCrown[NMODEL];   // x: model height, y: model crown radius, z: height of the crown's widest part (0..1), w: share of light stopped
varying vec2 vP;
varying vec4 vH;                // x: foot, y: top (both relative to the base), z: widest part 0..1, w: light stopped
varying float vSeed;
void main() {
  vec4 cr = uCrown[int(aInst1.w + 0.5)];
  float R = max(cr.y * aInst1.x, uMinRadius);
  vP = position.xy;
  vec2 w = uTileOrigin + aInst0.xz + position.xy * R * 1.15;
  vH = vec4(aInst0.y - uOccBase, aInst0.y + cr.x * aInst1.y - uOccBase, cr.z, cr.w);
  vSeed = aInst1.z;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`;

const CROWN_OCC_FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vH;
varying float vSeed;
void main() {
  // a lobed outline, so shadows are not discs
  float ang = atan(vP.y, vP.x);
  float rim = 1.0 + 0.13 * sin(ang * 3.0 + vSeed * 40.0) + 0.08 * sin(ang * 7.0 + vSeed * 91.0);
  float rho = length(vP) * 1.15 / rim;
  if (rho > 1.0) discard;
  float y = vH.x + (vH.y - vH.x) * (vH.z + (1.0 - vH.z) * sqrt(1.0 - rho * rho));
  gl_FragColor = vec4(y, 1.0 - vH.w, y, vH.w);
}
`;
