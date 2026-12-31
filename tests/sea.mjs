// How much open water and land each acceptance drawing shows from the final camera.
import { shapes } from './shapes.ts'
import { pack, unpack, trace, read } from '../src/draw/path.ts'
import { imagine, FRONT, SEA } from '../src/world/layout.ts'
import { dot, norm, rng } from '../src/core/math.ts'
const R = rng(1), P = []; while (P.length < 4000) { const d = norm([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]); if (dot(d, FRONT) > 0.15) P.push(d) }
for (const [k, s] of Object.entries(shapes)) { if (s.length < 3) continue; const b = pack({ portrait: true, strokes: [s] }), p = trace(unpack(b)), w = imagine(p, read(p, b)), n = {}; w.items.forEach((i) => (n[i.kind] = (n[i.kind] ?? 0) + 1)); let a = 0, c = 0; for (const d of P) { const q = dot(d, FRONT); c += q; if (w.height(d) < SEA - 1) a += q } console.log(k.padEnd(9), 'sea', (a / c).toFixed(2), JSON.stringify(n)) }
