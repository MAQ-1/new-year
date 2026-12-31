import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const c = new THREE.Color()
/** Paints a whole geometry one colour, or by position. Everything is un-indexed so facets stay crisp and pieces can be merged. */
export function tint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ((x: number, y: number, z: number, out: THREE.Color) => void)): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g, p = o.getAttribute('position'), a = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { if (typeof color === 'function') color(p.getX(i), p.getY(i), p.getZ(i), c); else c.set(color); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.deleteAttribute('uv'); if (!o.getAttribute('normal')) o.computeVertexNormals()
  return o
}
export const merge = (g: THREE.BufferGeometry[]) => { const m = mergeGeometries(g, false); if (!m) throw new Error('pieces do not match'); g.forEach((x) => x.dispose()); return m }
export const move = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)))
/** Bends every vertex; normals are rebuilt. */
export const warp = (g: THREE.BufferGeometry, f: (v: THREE.Vector3) => void) => { const p = g.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals(); return g }
export const shape = (pts: [number, number][]) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])))
/** A piece of card with real thickness and a slightly softened cut edge, centred on z. */
export const card = (s: THREE.Shape, depth = 0.02, bevel = 0.004, curve = 10) => { const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: curve, steps: 1 }); g.translate(0, 0, -(depth - bevel * 2) / 2); return g }
