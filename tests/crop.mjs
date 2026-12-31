// A close look at Pip in any state: node tests/crop.mjs <out.png> '<js>'
import { chromium } from 'playwright'
import { shapes } from './shapes.ts'
const [out, js] = process.argv.slice(2), b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11'] }), p = await b.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 }); await p.goto('http://localhost:5230/?dev'); await p.waitForFunction(() => window.ready)
await p.evaluate(({ s, js }) => { window.shapes = s; const a = window.app; a.debug.draw([s.wave.map((q) => ({ x: q.x * 1.33, y: q.y * 0.75 }))]); a.debug.at('end'); if (a.state !== 'world') a.arrive(); a.frozen = true; window.go = (s) => { for (let i = 0; i < s * 30; i++) a.advance(1 / 30) }; (0, eval)(js) }, { s: shapes, js }); const c = await p.evaluate(() => { const a = window.app, v = a.pip.group.position.clone(); v.y += 0.25; v.project(a.stage.camera); return [(v.x + 1) * 500, (1 - v.y) * 400] })
await p.waitForTimeout(200); await p.screenshot({ path: out, clip: { x: c[0] - 110, y: Math.max(0, c[1] - 90), width: 260, height: 180 } }); await b.close()
