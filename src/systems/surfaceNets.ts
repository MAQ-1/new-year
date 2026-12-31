export type Solid = { position: Float32Array<ArrayBuffer>; normal: Float32Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer> }
type Field = (x: number, y: number, z: number) => number
type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number]

/** Naive surface nets: one vertex per cell the surface passes through, joined into quads. Turns a distance field into a mesh. */
export const mesh = (f: Field, [x0, y0, z0, x1, y1, z1]: Box, step: number) => {
  const nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1
  const v = new Float32Array(nx * ny * nz)
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[id(i, j, k)] = f(x0 + i * step, y0 + j * step, z0 + k * step)
  const at = new Int32Array(nx * ny * nz).fill(-1)
  const pos: number[] = [], idx: number[] = []
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0
    const edge = (a: number, b: number, c: number, d: number, e: number, g: number) => {
      const p = v[id(i + a, j + b, k + c)], q = v[id(i + d, j + e, k + g)]
      if (p < 0 === q < 0) return
      const t = p / (p - q)
      sx += a + (d - a) * t; sy += b + (e - b) * t; sz += c + (g - c) * t; n++
    }
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1) }
    if (!n) continue
    at[id(i, j, k)] = pos.length / 3
    pos.push(x0 + (i + sx / n) * step, y0 + (j + sy / n) * step, z0 + (k + sz / n) * step)
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) idx.push(a, c, b, a, d, c)
    else idx.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = v[id(i, j, k)] < 0
    if (o !== v[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !o)
    if (o !== v[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !o)
    if (o !== v[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !o)
  }
  // Smooth normals: each vertex averages the triangles around it, weighted by their area.
  const nor = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2]
    const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) nor[v + k] += n[k]
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1
    nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l
  }
  return { position: new Float32Array(pos), normal: nor, index: new Uint32Array(idx) } satisfies Solid
}

export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
export const ellipsoid = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz
  const k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / rx, b / ry, c / rz)
  return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz)
}
/** A capsule whose radius changes along its length. */
export const limb = (x: number, y: number, z: number, a: number[], b: number[], ra: number, rb: number) => {
  const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2]
  const t = Math.max(0, Math.min(1, ((x - a[0]) * ax + (y - a[1]) * ay + (z - a[2]) * az) / (ax * ax + ay * ay + az * az)))
  return Math.hypot(x - a[0] - ax * t, y - a[1] - ay * t, z - a[2] - az * t) - (ra + (rb - ra) * t)
}
