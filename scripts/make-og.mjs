// Makes the social preview picture from a real world. Needs the dev server: node scripts/make-og.mjs
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { shapes } from '../tests/shapes.ts'
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto((process.env.URL_ ?? 'http://localhost:5230/') + '?dev'); await p.waitForFunction(() => window.ready); await p.evaluate((s) => { window.app.debug.draw([s]); window.app.debug.at('end'); window.app.ui.reset(); document.querySelector('#sound').remove() }, shapes.loops.map((q) => ({ x: q.x * 1.33, y: q.y * 0.75 })))
await p.addStyleTag({ content: '#og{position:absolute;left:64px;top:50%;transform:translateY(-54%);color:#342f2a}#og b{display:block;font:560 66px/1.08 Fraunces}#og i{display:block;font:500 40px/1.2 Caveat;margin-top:18px;color:#51493f}#ui>:not(#og){display:none!important}' }); await p.evaluate(() => { const d = document.createElement('div'); d.id = 'og'; d.innerHTML = '<b>How was<br>your 2026?</b><i>Draw it in one line.</i>'; document.getElementById('ui').append(d) }); await p.waitForTimeout(700)
writeFileSync('public/og.jpg', await p.screenshot({ type: 'jpeg', quality: 86 })); await b.close()
