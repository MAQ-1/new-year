import { Stage } from './core/stage.ts'
import { deskShot } from './core/shots.ts'
import { loadSheet, loadMotion } from './paper/data.ts'
import { Sheet } from './paper/sheet.ts'
import { Ink } from './paper/ink.ts'
import { Desk } from './desk/desk.ts'
import { lettering } from './paper/lettering.ts'
import { U } from './core/materials.ts'
const stage = new Stage(document.getElementById('view') as HTMLCanvasElement)
const [d] = await Promise.all([loadSheet(), document.fonts.load('440 20px Fraunces'), document.fonts.load('500 20px Caveat')])
const sheet = new Sheet(d, stage.portrait), ink = new Ink(stage.renderer, 480, stage.portrait), desk = new Desk(stage)
sheet.u.uInk.value = ink.target.texture; sheet.u.uText.value = lettering(stage.portrait, 480, 'top', stage.renderer); sheet.u.uWrite.value.set(1.3, 0)
stage.scene.add(sheet.mesh, desk.group)
const fit = () => { stage.resize(); const [w, h] = stage.portrait ? [3, 4] : [4, 3]; const s = deskShot(stage.aspect, w!, h!); Object.assign(stage.shot, s); desk.arrange(s.hw, s.hd, w!, h!) }
fit(); addEventListener('resize', fit)
loadMotion(d).then((m) => { sheet.setMotion(m); (window as any).ready = true })
const loop = (t: number) => { requestAnimationFrame(loop); U.uTime.value = t / 1000; desk.update(0.016, stage.studio.uStudio.value); ink.flush(); stage.render() }
requestAnimationFrame(loop)
Object.assign(window, { stage, sheet, ink, desk })
import { Pip, rest } from './pip/pip.ts'
import * as THREE from 'three'
const pip = new Pip(); stage.scene.add(pip.group); pip.group.scale.setScalar(0.5); pip.group.rotation.x = -Math.PI / 2 + 0.2; pip.group.position.set(-0.5, 0.05, 0.6)
const poses: any[] = [rest(), { ...rest(), mouth: 'grin', armA: [2.6, 0.3], armB: [-2.6, -0.3], up: 0.1, brow: 1 }, { ...rest(), lean: 0.3, footA: { x: 0.16, y: 0 }, footB: { x: -0.15, y: 0.06 }, armA: [-0.7, 0.8], armB: [0.8, 0.7], wind: 0.9 }, { ...rest(), prop: 'map', armA: [0.9, 1.0], mouth: 'wobble', brow: 0.6, browTilt: 0.35, head: 0.15 }]
Object.assign(window, { pip, THREE, show(i: number, s = 1.7) { let n = 0; const go = () => { requestAnimationFrame(go); pip.apply(poses[i], 0.016); n++ }; go(); pip.group.scale.setScalar(s); pip.group.position.set(-0.05, 0.1, 1.05) } })
