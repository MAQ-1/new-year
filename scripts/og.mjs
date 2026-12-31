// Takes the link-preview picture from the running dev server: node scripts/og.mjs
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto('http://localhost:5210/?quality=3')
await p.waitForFunction(() => window.__dev?.ready, null, { timeout: 40000 })
await p.evaluate(() => window.__dev.seek('bang', 6.1))
await p.addStyleTag({ content: '#ui{display:none}' })
await p.waitForTimeout(900)
await p.screenshot({ path: 'public/og.jpg', type: 'jpeg', quality: 86 })
await b.close()
