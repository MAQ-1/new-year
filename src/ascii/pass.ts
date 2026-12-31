import * as THREE from 'three'
import { FULLSCREEN_VERT } from '../shaders/common.ts'

export type Uniforms = Record<string, THREE.IUniform>

const triangle = new THREE.BufferGeometry()
triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))

export const rawMaterial = (fragment: string, uniforms: Uniforms, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'precision highp float;\n' + FULLSCREEN_VERT,
    fragmentShader: 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nin vec2 vUv;\n' + fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...extra,
  })

/** One triangle that covers the whole target. */
export const screenMesh = (m: THREE.Material) => {
  const mesh = new THREE.Mesh(triangle, m)
  mesh.frustumCulled = false
  return mesh
}

const cam = new THREE.Camera()

export class Pass {
  readonly scene = new THREE.Scene()
  readonly u: Uniforms
  readonly material: THREE.RawShaderMaterial
  constructor(fragment: string, uniforms: Uniforms, extra?: THREE.ShaderMaterialParameters) {
    this.u = uniforms
    this.material = rawMaterial(fragment, uniforms, extra)
    this.scene.add(screenMesh(this.material))
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    r.setRenderTarget(target)
    r.render(this.scene, cam)
  }
}
