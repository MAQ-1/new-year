import * as THREE from 'three'
import type { World } from '../ascii/ASCIIEngine.ts'
import { rawMaterial, screenMesh, type Uniforms } from '../ascii/pass.ts'
import { INK, NOISE, PALETTE } from '../shaders/common.ts'

export abstract class BaseWorld implements World {
  readonly scene = new THREE.Scene()
  readonly glyphs = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  /** Vertical field of view on a wide screen. Narrow screens open up so the subject still fits. */
  fov = 50
  protected aspect = 1
  constructor(near: number, far: number) {
    this.camera = new THREE.PerspectiveCamera(50, 1, near, far)
  }
  resize(aspect: number) {
    this.aspect = aspect
  }
  /** True when the screen is taller than it is wide. */
  get tall() { return this.aspect < 0.85 }
  protected lens(fov = this.fov, shiftX = 0, shiftY = 0) {
    const c = this.camera
    // Keep at least the horizontal view a 4:5 frame would have.
    const need = Math.tan((fov * Math.PI) / 360) * Math.max(1, Math.pow(0.8 / this.aspect, 0.72))
    c.fov = (Math.atan(need) * 360) / Math.PI
    c.aspect = this.aspect
    c.updateProjectionMatrix()
    if (shiftX || shiftY) {
      c.projectionMatrix.elements[8] -= shiftX
      c.projectionMatrix.elements[9] -= shiftY
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
    c.updateMatrixWorld()
  }
  /** A full-screen shader that knows the camera: ro is the eye, rd the direction through this pixel. */
  protected sky(body: string, uniforms: Uniforms, extra?: THREE.ShaderMaterialParameters) {
    const m = rawMaterial(`
      uniform mat4 uInv,uCamW; out vec4 o;
      ${NOISE}${PALETTE}${INK}
      ${body}
      void main(){
        vec4 v=uInv*vec4(vUv*2.-1.,.5,1.);
        vec3 ro=uCamW[3].xyz, rd=normalize((uCamW*vec4(v.xyz/v.w,0.)).xyz);
        shade(ro,rd);
      }`, { uInv: { value: this.camera.projectionMatrixInverse }, uCamW: { value: this.camera.matrixWorld }, ...uniforms }, extra)
    const mesh = screenMesh(m)
    mesh.renderOrder = -10
    return mesh
  }
}
