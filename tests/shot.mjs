// Development screenshots: node tests/shot.mjs out 1440x900 hold@1.5 bang@0.4 ...
// Runs several pages at once and tiles nothing: one PNG per moment, in shots/.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [, , name, size, ...moments] = process.argv
const [w, h] = size.split('x').map(Number)
const mobile = w < 700
mkdirSync('shots', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const run = async (list) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile })
  page.on('console', (m) => { if ((['error', 'warning'].includes(m.type()) || /ms/.test(m.text())) && !/GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)) })
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack?.split('\n')[1]))
  await page.goto(process.env.URL ?? 'http://localhost:5210/?quality=3', { waitUntil: 'load' })
  await page.waitForFunction(() => window.__dev?.ready, null, { timeout: 40000 })
  for (const m of list) {
    const [seg, t] = m.split('@')
    await page.evaluate(([s, t]) => window.__dev.seek(s, t), [seg, Number(t)])
    await page.waitForTimeout(Number(process.env.WAIT ?? 450))
    await page.screenshot({ path: `shots/${name}-${seg}-${t}.png` })
  }
  await page.close()
}
// Each lane loads the whole universe; more than two starve an integrated GPU and time out.
const lanes = Math.min(Number(process.env.LANES ?? 2), moments.length)
await Promise.all(Array.from({ length: lanes }, (_, i) => run(moments.filter((_, k) => k % lanes === i))))
await browser.close()
