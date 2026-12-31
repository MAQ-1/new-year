// The quiet moments: the pencil showing how, Pip watching clouds, a bird on Pip's head, the far side. node tests/quiet.mjs <out>
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { shapes } from './shapes.ts'
const out = process.argv[2]; mkdirSync(out, { recursive: true }); const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11'] }), p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), go = (s) => p.evaluate((s) => { window.app.frozen = true; for (let i = 0; i < s * 30; i++) window.app.advance(1 / 30) }, s), snap = async (n) => { await p.waitForTimeout(80); await p.screenshot({ path: `${out}/${n}.png` }) }
await p.goto((process.env.URL_ ?? 'http://localhost:5230/') + '?dev'); await p.waitForFunction(() => window.ready); await go(6.9); await snap('1-demo'); await go(4); await snap('2-demo-gone')
await p.evaluate((s) => { window.app.debug.draw([s]); window.app.debug.at('end') }, shapes.loops); await p.evaluate(() => { const a = window.app; if (a.state !== 'world') a.arrive(); a.bird.t = 9 }); await go(12); await snap('3-bird'); await go(10); await snap('4-sitting'); await p.evaluate(() => { window.app.lastTouch = 0; window.app.turn(3.1, 0) }); await go(0.2); await snap('5-behind'); await b.close()
