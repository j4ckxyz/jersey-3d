import * as THREE from 'three';

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.5, 1.0);
}
`;

/** A single full-screen triangle with a shader, rendered into a target. */
export class FullscreenPass {
  readonly mesh: THREE.Mesh;
  constructor(public material: THREE.ShaderMaterial) {
    material.depthTest = false;
    material.depthWrite = false;
    this.mesh = new THREE.Mesh(tri, material);
    this.mesh.frustumCulled = false;
  }
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void {
    const prev = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, cam);
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAuto;
  }
  dispose(): void {
    this.material.dispose();
  }
}

export function makePass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}): FullscreenPass {
  return new FullscreenPass(
    new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }),
  );
}
