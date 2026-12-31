// Runs a snippet in the app and prints the answer: node tests/probe.mjs <w>x<h> '<js>'  (QUERY adds to the address)
import { chromium } from 'playwright'
import { shapes } from './shapes.ts'
const [size, js] = process.argv.slice(2), [w, h] = size.split('x').map(Number), b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: w, height: h } })
p.on('pageerror', (e) => console.log(e.stack)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text()) })
await p.goto((process.env.URL_ ?? 'http://localhost:5230/') + '?dev' + (process.env.QUERY ?? '')); await p.waitForFunction(() => window.ready, null, { timeout: 25000 })
await p.evaluate((s) => { window.shapes = s }, shapes); const v = await p.evaluate(async (s) => await (0, eval)(`(async()=>{${s}})()`), js); console.log(typeof v === 'string' ? v : JSON.stringify(v)); await b.close()
