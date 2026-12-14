import * as THREE from 'three';
import { G } from '../core/globals';
import type { App, WorldModule } from '../core/App';
import type { Quality } from '../core/quality';
import { noiseTexture } from '../util/noise';
import { TerrainData, type HTile, WORLD_X0, WORLD_Z0, ROOT_SIZE, SAMPLES } from './TerrainData';
import type { Surface } from './Surface';
import { TERRAIN_FRAG, TERRAIN_FRAG_PLAIN, TERRAIN_VERT } from './terrain.glsl';

/**
 * Detail range of a level = RANGE x node size. With morphing confined to the last part of the
 * range, 1.85 is the smallest factor for which a node never reaches into the zone where its
 * coarser neighbours have begun to morph, i.e. levels always meet vertex to vertex:
 *   range + node diagonal <= MORPH_START x 2 x range   =>   RANGE >= 1.414 / (2 x 0.9 - 1) = 1.77
 */
const RANGE = 1.85;
const MORPH_START = 0.9;
const MORPH_END = 0.985;

interface Piece {
  x0: number;
  z0: number;
  size: number;
  level: number;
  half: boolean;
  tile: HTile;
  coarse: HTile;
  d2: number;
}

interface PieceMesh {
  mesh: THREE.Mesh;
  u: Record<string, THREE.IUniform>;
}

/** Grid of n x n quads plus a skirt; position = (grid x, grid z, 1 on skirt vertices). */
function makeGrid(n: number): THREE.BufferGeometry {
  const row = n + 1;
  const verts = new Float32Array((row * row + 4 * row) * 3);
  let v = 0;
  for (let z = 0; z <= n; z++) {
    for (let x = 0; x <= n; x++) {
      verts[v++] = x;
      verts[v++] = z;
      verts[v++] = 0;
    }
  }
  const idx: number[] = [];
  const at = (x: number, z: number): number => z * row + x;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const a = at(x, z);
      const b = at(x + 1, z);
      const c = at(x, z + 1);
      const d = at(x + 1, z + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  // skirts: a lowered copy of each edge, facing outwards
  let base = row * row;
  const edge = (pick: (i: number) => [number, number], flip: boolean): void => {
    for (let i = 0; i <= n; i++) {
      const [x, z] = pick(i);
      verts[v++] = x;
      verts[v++] = z;
      verts[v++] = 1;
    }
    for (let i = 0; i < n; i++) {
      const [x0, z0] = pick(i);
      const [x1, z1] = pick(i + 1);
      const t0 = at(x0, z0);
      const t1 = at(x1, z1);
      const s0 = base + i;
      const s1 = base + i + 1;
      if (flip) idx.push(t0, s0, t1, t1, s0, s1);
      else idx.push(t0, t1, s0, t1, s1, s0);
    }
    base += row;
  };
  edge((i) => [i, 0], false); // north, faces -z
  edge((i) => [i, n], true); // south, faces +z
  edge((i) => [0, i], true); // west, faces -x
  edge((i) => [n, i], false); // east, faces +x
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-Infinity, -Infinity, -Infinity), new THREE.Vector3(Infinity, Infinity, Infinity));
  return g;
}

const RANGE_OUT = { min: 0, max: 0 };

/**
 * The ground. A quadtree of nodes is selected around the viewer every frame (finer nearby) and
 * drawn with pooled grid meshes; see terrain.glsl.ts for how the levels are stitched.
 */
export class Terrain implements WorldModule {
  readonly group = new THREE.Group();
  /** what was drawn last frame (for the HUD and tests) */
  readonly stats = { pieces: 0, triangles: 0, tiles: 0, finest: 0 };

  private n = 32;
  private shift = 3; // log2(256 / n): node level - shift = height tile level
  private maxNodeLevel = 8;
  private detail = 1;
  private ranges: number[] = [];
  private geoFull!: THREE.BufferGeometry;
  private geoHalf!: THREE.BufferGeometry;
  private poolFull: PieceMesh[] = [];
  private poolHalf: PieceMesh[] = [];
  private store: Piece[] = [];
  private active: Piece[] = [];
  private frustum = new THREE.Frustum();
  private box = new THREE.Box3();
  private pv = new THREE.Matrix4();
  private waiting = false;
  private cx = 0;
  private cz = 0;
  private hagl2 = 0;
  private shared = {
    uCam: { value: new THREE.Vector3() },
    uHScale: { value: new THREE.Vector2() },
    uNoise: { value: noiseTexture() },
  };

  /**
   * @param surface what the ground is made of (materials, land cover, satellite colour); without
   *   it the terrain is drawn in plain colours
   */
  constructor(
    readonly data: TerrainData,
    readonly surface: Surface | null,
    quality: Quality,
  ) {
    this.group.name = 'terrain';
    this.shared.uHScale.value.set(data.meta.height.scale, data.meta.height.offset);
    this.setQuality(quality);
  }

  setQuality(q: Quality): void {
    const n = q.terrainGrid;
    if (n !== this.n || !this.geoFull) {
      for (const p of [...this.poolFull, ...this.poolHalf]) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
      }
      this.poolFull = [];
      this.poolHalf = [];
      this.geoFull?.dispose();
      this.geoHalf?.dispose();
      this.n = n;
      this.shift = Math.round(Math.log2((SAMPLES - 1) / n));
      this.geoFull = makeGrid(n);
      this.geoHalf = makeGrid(n / 2);
    }
    this.detail = Math.max(1, q.terrainDetail);
    this.maxNodeLevel = Math.min(q.terrainMaxLevel, this.data.maxLevel + this.shift);
    this.ranges = [];
    for (let l = 0; l <= this.maxNodeLevel; l++) this.ranges.push((RANGE * this.detail * ROOT_SIZE) / 2 ** l);
    this.surface?.setQuality(q);
    this.data.anisotropy = q.anisotropy;
    this.data.maxTiles = q.name === 'low' ? 130 : q.name === 'medium' ? 180 : 240;
  }

  idle(): boolean {
    return !this.waiting && this.data.workers.pending === 0;
  }

  update(app: App): void {
    const cam = app.camera;
    const data = this.data;
    cam.updateMatrixWorld();
    this.cx = cam.position.x;
    this.cz = cam.position.z;
    data.camX = this.cx;
    data.camZ = this.cz;
    const ground = data.heightAt(this.cx, this.cz) ?? 0;
    const hagl = Math.max(0, cam.position.y - ground);
    this.hagl2 = hagl * hagl;
    this.shared.uCam.value.set(this.hagl2, cam.position.y, 0);
    this.surface?.update(app);
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const reversed = (cam as unknown as { reversedDepth?: boolean }).reversedDepth === true;
    this.frustum.setFromProjectionMatrix(this.pv, THREE.WebGLCoordinateSystem, reversed);

    this.active.length = 0;
    this.waiting = false;
    const root = data.get(0, 0, 0);
    if (root) this.select(0, 0, 0, root, root);
    this.active.sort((a, b) => a.d2 - b.d2);

    let nf = 0;
    let nh = 0;
    let tris = 0;
    let finest = 0;
    for (let i = 0; i < this.active.length; i++) {
      const p = this.active[i];
      const pool = p.half ? this.poolHalf : this.poolFull;
      const k = p.half ? nh++ : nf++;
      const pm = pool[k] ?? (pool[k] = this.makeMesh(p.half));
      const s = ROOT_SIZE / 2 ** p.level / this.n;
      const ts = p.tile.size / (SAMPLES - 1);
      const u = pm.u;
      (u.uNodeRel.value as THREE.Vector2).set(p.x0 - this.cx, p.z0 - this.cz);
      u.uSpacing.value = s;
      (u.uTex.value as THREE.Vector4).set((p.x0 - p.tile.x0) / ts, (p.z0 - p.tile.z0) / ts, s / ts, Math.min(Math.max(s * 2.5, 3), 150));
      const r = this.ranges[p.level];
      if (p.level > 0) (u.uLod.value as THREE.Vector4).set(r * MORPH_START, 1 / (r * (MORPH_END - MORPH_START)), 0, 0);
      else (u.uLod.value as THREE.Vector4).set(1e20, 0, 0, 0);
      const tsB = p.coarse.size / (SAMPLES - 1);
      (u.uTexB.value as THREE.Vector4).set((p.x0 - p.coarse.x0) / tsB, (p.z0 - p.coarse.z0) / tsB, s / tsB, 0);
      u.uHeightTex.value = p.tile.heightTex;
      u.uHeightTexB.value = p.coarse.heightTex;
      u.uSlopeA.value = p.tile.slopeTex;
      u.uSlopeB.value = p.coarse.slopeTex;
      (u.uNrmA.value as THREE.Vector4).set(p.tile.x0 - this.cx, p.tile.z0 - this.cz, (SAMPLES - 1) / p.tile.size, 0);
      (u.uNrmB.value as THREE.Vector4).set(p.coarse.x0 - this.cx, p.coarse.z0 - this.cz, (SAMPLES - 1) / p.coarse.size, 0);
      if (this.surface) {
        const ct = p.tile.classTex;
        u.uClassTex.value = ct ?? this.surface.seaClass;
        // tiles of the detailed levels without class data are open sea; coarser levels have none at all
        if (ct) (u.uCls.value as THREE.Vector4).set(p.tile.x0 - this.cx, p.tile.z0 - this.cz, (SAMPLES - 1) / p.tile.size, SAMPLES - 1);
        else (u.uCls.value as THREE.Vector4).set(0, 0, 0, p.tile.level >= data.minClassLevel ? 0 : -1);
      }
      pm.mesh.visible = true;
      pm.mesh.renderOrder = i * 0.001;
      const q = p.half ? this.n / 2 : this.n;
      tris += q * q * 2 + q * 8;
      if (p.level > finest) finest = p.level;
    }
    for (let i = nf; i < this.poolFull.length; i++) this.poolFull[i].mesh.visible = false;
    for (let i = nh; i < this.poolHalf.length; i++) this.poolHalf[i].mesh.visible = false;
    this.stats.pieces = this.active.length;
    this.stats.triangles = tris;
    this.stats.tiles = data.tiles.size;
    this.stats.finest = finest;
    data.trim();
  }

  private makeMesh(half: boolean): PieceMesh {
    const uniforms: Record<string, THREE.IUniform> = {
      uHeightTex: { value: null },
      uHeightTexB: { value: null },
      uTexB: { value: new THREE.Vector4() },
      uSlopeA: { value: null },
      uSlopeB: { value: null },
      uNodeRel: { value: new THREE.Vector2() },
      uSpacing: { value: 1 },
      uTex: { value: new THREE.Vector4() },
      uLod: { value: new THREE.Vector4() },
      uNrmA: { value: new THREE.Vector4() },
      uNrmB: { value: new THREE.Vector4() },
      uCam: this.shared.uCam,
      uHScale: this.shared.uHScale,
      uNoise: this.shared.uNoise,
      uKeyDir: G.uKeyDir,
      uKeyColor: G.uKeyColor,
      uAmbientSky: G.uAmbientSky,
      uAmbientGround: G.uAmbientGround,
      uSeaLevel: G.uSeaLevel,
      uCurvature: G.uCurvature,
      uTime: G.uTime,
      uSkyLUT: G.uSkyLUT,
      uSkyLutSize: G.uSkyLutSize,
      uSkyScale: G.uSkyScale,
      uCameraHeightKm: G.uCameraHeightKm,
      uFogRayleigh: G.uFogRayleigh,
      uFogMie: G.uFogMie,
      uExposure: G.uExposure,
    };
    if (this.surface) {
      Object.assign(uniforms, this.surface.uniforms);
      uniforms.uClassTex = { value: this.surface.seaClass };
      uniforms.uCls = { value: new THREE.Vector4(0, 0, 0, -1) };
    }
    const mat = new THREE.ShaderMaterial({ vertexShader: TERRAIN_VERT, fragmentShader: this.surface ? TERRAIN_FRAG : TERRAIN_FRAG_PLAIN, uniforms });
    const mesh = new THREE.Mesh(half ? this.geoHalf : this.geoFull, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return { mesh, u: uniforms };
  }

  /** Recursive CDLOD selection. Returns false when the node is out of its level's range (the caller then covers it at its own level). */
  private select(level: number, ix: number, iz: number, tile: HTile, coarse: HTile): boolean {
    const size = ROOT_SIZE / 2 ** level;
    const x0 = WORLD_X0 + ix * size;
    const z0 = WORLD_Z0 + iz * size;
    const dx = Math.max(x0 - this.cx, 0, this.cx - (x0 + size));
    const dz = Math.max(z0 - this.cz, 0, this.cz - (z0 + size));
    const d2 = dx * dx + dz * dz + this.hagl2;
    const r = this.ranges[level];
    if (level > 0 && d2 > r * r) return false;
    if (!this.visible(tile, x0, z0, size)) return true;

    if (level < this.maxNodeLevel) {
      const rc = this.ranges[level + 1];
      if (d2 <= rc * rc) {
        // all four children read the same height tile
        const tl = Math.max(0, level + 1 - this.shift);
        const sh = level + 1 - tl;
        const tx = (ix * 2) >> sh;
        const ty = (iz * 2) >> sh;
        const ct = this.data.get(tl, tx, ty);
        if (ct) {
          const half = size / 2;
          for (let c = 0; c < 4; c++) {
            const ox = c & 1;
            const oz = c >> 1;
            if (!this.select(level + 1, ix * 2 + ox, iz * 2 + oz, ct, tile)) {
              const qx = x0 + ox * half;
              const qz = z0 + oz * half;
              if (this.visible(tile, qx, qz, half)) this.emit(level, qx, qz, half, true, tile, coarse);
            }
          }
          return true;
        }
        if (this.data.loading(tl, tx, ty)) this.waiting = true;
      }
    }
    this.emit(level, x0, z0, size, false, tile, coarse);
    return true;
  }

  private visible(tile: HTile, x0: number, z0: number, size: number): boolean {
    this.data.rangeIn(tile, x0, z0, size, RANGE_OUT);
    this.box.min.set(x0, RANGE_OUT.min - 1, z0);
    this.box.max.set(x0 + size, RANGE_OUT.max + 1, z0 + size);
    return this.frustum.intersectsBox(this.box);
  }

  private emit(level: number, x0: number, z0: number, size: number, half: boolean, tile: HTile, coarse: HTile): void {
    const i = this.active.length;
    const p = this.store[i] ?? (this.store[i] = { x0: 0, z0: 0, size: 0, level: 0, half: false, tile, coarse, d2: 0 });
    const dx = Math.max(x0 - this.cx, 0, this.cx - (x0 + size));
    const dz = Math.max(z0 - this.cz, 0, this.cz - (z0 + size));
    p.x0 = x0;
    p.z0 = z0;
    p.size = size;
    p.level = level;
    p.half = half;
    p.tile = tile;
    p.coarse = coarse;
    p.d2 = dx * dx + dz * dz;
    tile.lastUsed = this.data.frame;
    coarse.lastUsed = this.data.frame;
    this.active.push(p);
  }
}
