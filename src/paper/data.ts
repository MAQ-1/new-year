/** The baked crumple (see scripts/bake-crumple.mjs). Files are gzip whatever the server says about them. */
async function open(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`)
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2)
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export type SheetData = { n: number; t: number; frames: number; rest: Float32Array; index: Uint16Array; facet: Uint16Array; loop: Uint16Array; crease: Uint8Array }
export type MotionData = { pos: Float32Array[]; ao: Uint8Array[] }

export async function loadSheet(): Promise<SheetData> {
  const b = await open('/data/sheet.bin'), [, n, t, frames, l] = new Uint32Array(b, 0, 5) as unknown as [number, number, number, number, number]; let o = 20
  const take = <T>(C: { new (b: ArrayBuffer): T; BYTES_PER_ELEMENT: number }, k: number) => { const e = o + k * C.BYTES_PER_ELEMENT, a = new C(b.slice(o, e)); o = e; return a }
  const rest = Float32Array.from(take(Int16Array, n * 2), (v) => v / 10000)
  const index = take(Uint16Array, t * 3), facet = take(Uint16Array, t), loop = take(Uint16Array, l), crease = take(Uint8Array, n)
  // a torn edge wanders; it does not scallop
  loop.forEach((v, i) => { for (const [d, e] of [[0, 2], [1, 1.5]] as const) { const p = rest[v * 2 + d]!, a = Math.abs(p); if (a > e - 0.03) rest[v * 2 + d] = Math.sign(p) * (e + (a - e) * 0.3 + 0.005 * Math.sin(i * 0.37) + 0.004 * Math.sin(i * 1.9)) } })
  return { n, t, frames, rest, index, facet, loop, crease }
}
export async function loadMotion({ n, frames }: SheetData): Promise<MotionData> {
  const b = await open('/data/crumple.bin'), q = new Int16Array(b, 0, n * 3 * frames), last = new Int32Array(n * 3), v = new Int32Array(n * 3), pos: Float32Array[] = [], ao: Uint8Array[] = []
  for (let f = 0; f < frames; f++) {
    const F = new Float32Array(n * 3)
    for (let d = 0; d < 3; d++) for (let i = 0; i < n; i++) { const k = i * 3 + d; v[k]! += q[f * n * 3 + d * n + i]!; last[k]! += v[k]!; F[k] = last[k]! * 0.0004 }
    pos.push(F); ao.push(new Uint8Array(b, n * 6 * frames + f * n, n))
  }
  return { pos, ao }
}
