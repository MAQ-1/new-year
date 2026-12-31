// CPU profile of the first seconds, by function. node tests/startup.mjs
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11'] }), p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), c = await p.context().newCDPSession(p)
await c.send('Profiler.enable'); await c.send('Profiler.start'); await p.goto((process.env.URL_ ?? 'http://localhost:5230/') + '?dev'); await p.waitForFunction(() => document.body.classList.contains('here')); const { profile: f } = await c.send('Profiler.stop')
const by = new Map(f.nodes.map((n) => [n.id, n])), up = new Map(); f.nodes.forEach((n) => n.children?.forEach((k) => up.set(k, n.id))); const total = {}, self = {}
f.samples.forEach((s, i) => { const d = f.timeDeltas[i] / 1000, seen = new Set(); self[by.get(s).callFrame.functionName || '?'] = (self[by.get(s).callFrame.functionName || '?'] ?? 0) + d; for (let n = s; n; n = up.get(n)) { const k = by.get(n).callFrame.functionName; if (k && !seen.has(k)) { seen.add(k); total[k] = (total[k] ?? 0) + d } } })
const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '); console.log('self:', top(self, 14)); console.log('total:', top(total, 40)); await b.close()
