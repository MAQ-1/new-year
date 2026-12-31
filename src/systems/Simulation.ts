import * as THREE from 'three'
import { Pass, type Uniforms } from '../ascii/pass.ts'

/** State kept in a texture and advanced by a shader: one texel per particle, position in xy, velocity in zw. */
export class Simulation {
  readonly width: number
  readonly height: number
  readonly u: Uniforms
  private targets: THREE.WebGLRenderTarget[]
  private step: Pass
  private at = 0
  private renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, fragment: string, uniforms: Uniforms) {
    this.renderer = renderer
    this.width = width
    this.height = height
    // iPhones historically render to 16-bit float but not 32-bit, so 16-bit is the fallback.
    const full = renderer.extensions.has('EXT_color_buffer_float')
    const make = () => new THREE.WebGLRenderTarget(width, height, {
      type: full ? THREE.FloatType : THREE.HalfFloatType,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    })
    this.targets = [make(), make()]
    this.u = { uState: { value: null }, uDt: { value: 0 }, uReset: { value: 1 }, ...uniforms }
    this.step = new Pass('uniform sampler2D uState; uniform float uDt,uReset; out vec4 o;\n' + fragment, this.u)
  }
  get texture() { return this.targets[this.at].texture }
  /** The next step starts again from rest. */
  reset() { this.u.uReset.value = 1 }
  advance(dt: number) {
    this.u.uState.value = this.targets[this.at].texture
    this.u.uDt.value = Math.min(dt, 1 / 30)
    this.at = 1 - this.at
    this.step.render(this.renderer, this.targets[this.at])
    this.u.uReset.value = 0
  }
  dispose() {
    this.targets.forEach((t) => t.dispose())
    this.step.material.dispose()
  }
}
