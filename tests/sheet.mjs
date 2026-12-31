// Tiles screenshots into one sheet: node tests/sheet.mjs out columns width file...
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const [, , out, cols, width, ...files] = process.argv
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: Number(width), height: 100 } })
await p.setContent(`<body style="margin:0;background:#333;display:grid;gap:4px;grid-template-columns:repeat(${cols},1fr)">${files.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(`shots/${f}.png`).toString('base64')}"><b style="position:absolute;left:4px;top:2px;color:#0f0;font:12px sans-serif">${f}</b></div>`).join('')}</body>`)
await p.screenshot({ path: `shots/${out}.png`, fullPage: true })
await b.close()
