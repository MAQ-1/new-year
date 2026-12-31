import { SHAPES, type Shape } from './bodyShapes.ts'

const post = postMessage as (m: unknown, t?: Transferable[]) => void
for (const k of Object.keys(SHAPES) as Shape[]) {
  const s = SHAPES[k]()
  post({ k, s }, [s.position.buffer, s.normal.buffer, s.index.buffer])
}
post(null)
