import * as THREE from 'three'
import type { Stage } from '../core/stage.ts'
import { type V3 } from '../core/math.ts'
import { fromSaved, read, trace, unpack } from '../draw/path.ts'
import type { SheetData } from '../paper/data.ts'
import { Ink } from '../paper/ink.ts'
import { Sheet } from '../paper/sheet.ts'
import { type World, TILT, imagine, toPage } from '../world/layout.ts'
import { Planet } from '../world/planet.ts'

/** A finished planet as the meeting sees it, whether it was just folded here or arrived in a letter. */
export type Orb = { group: THREE.Group; planet: Planet; sheet: Sheet; world: World }
export const TILTED = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), TILT)
const BACK = TILTED.clone().invert(), v = new THREE.Vector3()

/** Where the ground is under a direction seen from the planet's middle: `side` radians to the right of the top, `front` towards the camera. Relative to the middle. */
export function ground(o: Orb, side: number, front: number, out: THREE.Vector3) {
  v.set(Math.sin(side), Math.cos(side), front).normalize(); const d = v.clone().applyQuaternion(BACK), p = toPage([d.x, d.y, d.z] as V3, o.world.portrait)
  if (o.sheet.locate(p.x, p.y, out, undefined, true)) { const r = out.sub(o.sheet.centre).length(); return out.copy(v).multiplyScalar(r) }
  return out.copy(v).multiplyScalar(1 + o.world.height([d.x, d.y, d.z]))
}

/** Someone else's world, grown again from its seed and its drawing. Everything stands at once: it was folded long ago. */
export class Globe implements Orb {
  group = new THREE.Group(); planet: Planet; sheet: Sheet; world: World; private ink: Ink
  constructor(stage: Stage, data: SheetData, saved: unknown) {
    const s = fromSaved(saved), d = s && unpack(s.bytes); if (!s || !d) throw new Error('not a world')
    const path = trace(d); this.world = imagine(path, { ...read(path, s.bytes), seed: s.seed })
    const sheet = this.sheet = new Sheet(data, d.portrait); sheet.setWorld(this.world); sheet.bloom(); sheet.u.uSoft.value = 0.18; sheet.u.uWrinkle.value = 0.3
    this.ink = new Ink(stage.renderer, [288, 384, 480][stage.tier]!, d.portrait); this.ink.draw(d.strokes); this.ink.flush(); sheet.u.uInk.value = this.ink.target.texture
    const p = this.planet = new Planet(this.world, sheet, stage.tier); p.finish(); p.lights = p.mill = 1
    sheet.mesh.position.copy(sheet.centre).multiplyScalar(-1); this.group.add(p.root, sheet.mesh); this.group.quaternion.copy(TILTED)
    // the flag was planted before this world was sent
    p.flag.visible = true; p.flagU.uOpen.value = 1; p.flag.position.copy(p.flagAt).setLength(p.flagAt.length() - 0.015); p.flag.scale.setScalar(1.04); p.flag.quaternion.copy(BACK).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.04))
    stage.scene.add(this.group, p.air)
  }
  show(on: boolean) { this.group.visible = this.planet.air.visible = on }
  place(x: number, y: number, z: number) { this.group.position.set(x, y, z); this.planet.air.position.set(x, y, z) }
  dispose() { this.planet.dispose(); this.sheet.dispose(); this.ink.target.dispose(); this.group.removeFromParent() }
}
