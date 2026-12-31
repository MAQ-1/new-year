// Renders the paper grain used behind buttons and the letter into a small tile, so browsers never have to compute it live.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' }), p = await b.newPage({ viewport: { width: 220, height: 220 } })
const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.55 .7' numOctaves='4' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .45 0 0 0 0 .34 0 0 0 0 .22 0 0 0 .38 -.13'/></filter><rect width='220' height='220' filter='url(#n)'/></svg>`
const u = await p.evaluate(async (s) => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(s); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 220; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.6) }, svg)
writeFileSync('public/grain.webp', Buffer.from(u.split(',')[1], 'base64')); console.log(Buffer.from(u.split(',')[1], 'base64').length, 'bytes'); await b.close()
