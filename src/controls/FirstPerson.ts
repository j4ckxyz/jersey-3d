import * as THREE from 'three';

export type MoveMode = 'walk' | 'fly';

export interface GroundProbe {
  /** terrain height (m above datum) at world x,z or null when not loaded */
  height(x: number, z: number): number | null;
  /** still-water level */
  seaLevel(): number;
  /** push a circle of radius r at (x,z) out of solid things; returns the corrected position */
  collide?(x: number, z: number, y: number, r: number, out: THREE.Vector2): void;
  /** the nearest spot to (x, z) that is not inside a building; false when none was found */
  outside?(x: number, z: number, out: THREE.Vector2): boolean;
}

const EYE = 1.68;
const WALK = 1.45; // m/s, a relaxed walking pace
const RUN = 5.2;
const GRAVITY = 9.81;

/**
 * First-person camera: mouse look (pointer lock, or drag when lock is unavailable), WASD to
 * move at real human speeds, Space to jump, F to toggle a free-fly mode for covering ground.
 */
export class FirstPersonControls {
  mode: MoveMode = 'walk';
  yaw = 0; // radians, 0 looks north (-z), positive turns towards east
  pitch = 0;
  readonly position = new THREE.Vector3(0, 100, 0);
  readonly velocity = new THREE.Vector3();
  flySpeed = 40;
  onGround = false;
  swimming = false;
  locked = false;
  enabled = true;
  /** distance walked, drives the subtle head bob */
  private stride = 0;
  private keys = new Set<string>();
  private dragging = false;
  private tmp = new THREE.Vector2();
  onModeChange: ((m: MoveMode) => void) | null = null;
  onLockChange: ((locked: boolean) => void) | null = null;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private dom: HTMLElement,
    private ground: GroundProbe,
  ) {
    dom.addEventListener('click', () => {
      if (!this.enabled || this.locked) return;
      const p = dom.requestPointerLock?.() as unknown;
      if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => undefined);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      this.onLockChange?.(this.locked);
      if (!this.locked) this.keys.clear();
    });
    dom.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.dragging = true;
    });
    window.addEventListener('mouseup', () => (this.dragging = false));
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) this.look(e.movementX, e.movementY);
    });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.setMode(this.mode === 'walk' ? 'fly' : 'walk');
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'fly') return;
        this.flySpeed = Math.min(1500, Math.max(2, this.flySpeed * Math.pow(1.0015, -e.deltaY)));
        e.preventDefault();
      },
      { passive: false },
    );
  }

  setMode(m: MoveMode): void {
    this.mode = m;
    this.velocity.set(0, 0, 0);
    this.onModeChange?.(m);
  }

  look(dx: number, dy: number): void {
    const s = 0.0021 * (this.camera.fov / 60);
    this.yaw += dx * s;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * s));
  }

  /** Place the viewer; y is ignored in walk mode (snaps to the ground). */
  teleport(x: number, z: number, yawDeg?: number, y?: number, pitchDeg?: number): void {
    this.position.set(x, y ?? this.position.y, z);
    if (yawDeg !== undefined) this.yaw = (yawDeg * Math.PI) / 180;
    if (pitchDeg !== undefined) this.pitch = (pitchDeg * Math.PI) / 180;
    this.velocity.set(0, 0, 0);
    if (y === undefined) {
      // never set a walker down indoors
      if (this.ground.outside && this.ground.outside(x, z, this.tmp)) {
        x = this.tmp.x;
        z = this.tmp.y;
        this.position.x = x;
        this.position.z = z;
      }
      const h = this.ground.height(x, z);
      if (h !== null) this.position.y = Math.max(h, this.ground.seaLevel() - 1.2) + EYE;
    }
    this.apply(0);
  }

  update(dt: number): void {
    dt = Math.min(dt, 0.1);
    const k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const fast = k.has('ShiftLeft') || k.has('ShiftRight');
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // forward = (sin yaw, 0, -cos yaw), right = (cos yaw, 0, sin yaw)
    let wx = sy * fwd + cy * right;
    let wz = -cy * fwd + sy * right;
    const len = Math.hypot(wx, wz);
    if (len > 1) {
      wx /= len;
      wz /= len;
    }
    const p = this.position;
    const v = this.velocity;

    if (this.mode === 'fly') {
      const speed = this.flySpeed * (fast ? 5 : 1);
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      const up = (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') ? 1 : 0);
      const tx = (sy * cp * fwd + cy * right) * speed;
      const ty = (sp * fwd + up) * speed;
      const tz = (-cy * cp * fwd + sy * right) * speed;
      const a = 1 - Math.exp(-dt * 8);
      v.x += (tx - v.x) * a;
      v.y += (ty - v.y) * a;
      v.z += (tz - v.z) * a;
      p.addScaledVector(v, dt);
      const h = this.ground.height(p.x, p.z);
      const floor = Math.max(h ?? -1e9, this.ground.seaLevel()) + 0.6;
      if (p.y < floor) {
        p.y = floor;
        if (v.y < 0) v.y = 0;
      }
      this.onGround = false;
      this.swimming = false;
    } else {
      const sea = this.ground.seaLevel();
      let h = this.ground.height(p.x, p.z);
      const depth = h === null ? 0 : sea - h;
      this.swimming = depth > 1.25;
      const speed = this.swimming ? (fast ? 1.6 : 0.9) : fast ? RUN : WALK;
      const a = 1 - Math.exp(-dt * (this.onGround || this.swimming ? 10 : 2));
      v.x += (wx * speed - v.x) * a;
      v.z += (wz * speed - v.z) * a;
      let nx = p.x + v.x * dt;
      let nz = p.z + v.z * dt;
      if (this.ground.collide) {
        this.ground.collide(nx, nz, p.y - EYE, 0.35, this.tmp);
        nx = this.tmp.x;
        nz = this.tmp.y;
      }
      // refuse to walk up near-vertical faces
      const nh = this.ground.height(nx, nz);
      if (h !== null && nh !== null && this.onGround) {
        const run = Math.hypot(nx - p.x, nz - p.z);
        if (run > 1e-4 && (nh - h) / run > 1.9) {
          nx = p.x;
          nz = p.z;
          v.x = 0;
          v.z = 0;
        }
      }
      this.stride += Math.hypot(nx - p.x, nz - p.z);
      p.x = nx;
      p.z = nz;
      h = this.ground.height(p.x, p.z);
      if (h === null) {
        // terrain not streamed in yet: hold altitude
        v.y = 0;
      } else if (this.swimming) {
        const target = sea + 0.22;
        p.y += (target - p.y) * (1 - Math.exp(-dt * 5));
        v.y = 0;
        this.onGround = false;
      } else {
        const feet = h + EYE;
        if (this.onGround && k.has('Space')) {
          v.y = 4.4;
          this.onGround = false;
        }
        if (!this.onGround || p.y > feet + 0.35) {
          v.y -= GRAVITY * dt;
          p.y += v.y * dt;
          this.onGround = false;
          if (p.y <= feet) {
            p.y = feet;
            v.y = 0;
            this.onGround = true;
          }
        } else {
          // stick to the ground, smoothing small steps
          p.y += (feet - p.y) * (1 - Math.exp(-dt * 18));
          v.y = 0;
          this.onGround = true;
        }
      }
    }
    this.apply(dt);
  }

  private apply(_dt: number): void {
    const c = this.camera;
    c.position.copy(this.position);
    if (this.mode === 'walk' && this.onGround) {
      const sp = Math.hypot(this.velocity.x, this.velocity.z);
      const amt = Math.min(sp / RUN, 1) * 0.028 + (sp > 0.2 ? 0.012 : 0);
      c.position.y += Math.sin(this.stride * (Math.PI * 2 / 1.5)) * amt;
    }
    c.rotation.order = 'YXZ';
    c.rotation.set(this.pitch, -this.yaw, 0);
  }
}
