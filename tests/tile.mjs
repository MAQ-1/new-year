// Puts several screenshots on one contact sheet: node tests/tile.mjs out.png columns cell-width a.png b.png ...
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const [out, cols, w, ...files] = process.argv.slice(2), b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' }), p = await b.newPage({ viewport: { width: cols * w, height: 300 } })
await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);background:#222}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:4px;top:2px;font:12px sans-serif;color:#fff;background:#0009;padding:1px 5px}</style>${files.map((f) => `<figure><img src="data:image/png;base64,${readFileSync(f).toString('base64')}"><figcaption>${f.split(/[\\/]/).pop().replace('.png', '')}</figcaption></figure>`).join('')}`)
await p.screenshot({ path: out, fullPage: true }); await b.close()
