import { rng } from '../src/core/math.ts'
import type { Stroke } from '../src/draw/path.ts'
const curve = (n: number, f: (t: number) => [number, number], jitter = 0.004): Stroke => { const r = rng(n); return Array.from({ length: n + 1 }, (_, i) => { const [x, y] = f(i / n); return { x: x + (r() - 0.5) * jitter * 2, y: y + (r() - 0.5) * jitter * 2 } }) }
const poly = (P: [number, number][], n = 24): Stroke => P.slice(1).flatMap((b, k) => { const a = P[k]!; return Array.from({ length: n }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n })) }).concat([{ x: P.at(-1)![0], y: P.at(-1)![1] }])
const T = Math.PI * 2
/** The acceptance drawings, in portrait page units (3 x 4). */
export const shapes: Record<string, Stroke> = {
  line: curve(60, (t) => [-1.1 + 2.2 * t, -0.3 + 0.05 * t]),
  dot: [{ x: 0.2, y: -0.4 }],
  tiny: curve(8, (t) => [0.1 + 0.25 * t, -0.2]),
  wave: curve(120, (t) => [-1.2 + 2.4 * t, -0.3 + 0.45 * Math.sin(t * 11)]),
  zigzag: poly([[-1.25, -0.9], [-0.85, 0.5], [-0.5, -0.8], [-0.1, 0.8], [0.3, -0.9], [0.7, 0.6], [1.2, -0.7]]),
  circle: curve(90, (t) => [0.75 * Math.sin(t * T * 0.98), -0.3 + 0.75 * Math.cos(t * T * 0.98)]),
  square: poly([[-0.8, 0.4], [0.8, 0.4], [0.8, -1.1], [-0.8, -1.1], [-0.8, 0.36]]),
  heart: curve(120, (t) => { const a = t * T; return [0.055 * 16 * Math.sin(a) ** 3, -0.2 + 0.055 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] }),
  heart2: [...curve(60, (t) => { const a = Math.PI + t * Math.PI, s = 0.05; return [s * 16 * Math.sin(a) ** 3, -0.2 + s * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] }, 0.012), ...curve(60, (t) => { const a = t * Math.PI, s = 0.052; return [s * 16 * Math.sin(a) ** 3, -0.18 + s * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] }, 0.012)],
  spiral: curve(260, (t) => { const a = t * T * 3.4, r = 0.12 + 1.0 * t; return [r * Math.cos(a), -0.3 + r * Math.sin(a)] }),
  loops: curve(260, (t) => [-1.1 + 2.2 * t + 0.33 * Math.sin(t * T * 3), -0.4 + 0.33 * (1 - Math.cos(t * T * 3))]),
  scribble: (() => { const r = rng(9), P: [number, number][] = Array.from({ length: 46 }, () => [(r() - 0.5) * 2.5, (r() - 0.5) * 2.8 - 0.2]); return poly(P, 14) })(),
  endless: curve(3000, (t) => [1.3 * Math.sin(t * 140) * Math.cos(t * 9), -0.2 + 1.5 * Math.sin(t * 97 + 1)]),
}
