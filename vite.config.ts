import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Link previews need an absolute image address. Vercel provides the production domain at build time.
const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')

// The local preview answers with the same security headers as the real site, so problems show up here first.
const live = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const headers = Object.fromEntries(live.headers.at(-1)!.headers.map((h) => [h.key, h.value]))

export default defineConfig({
  plugins: [{ name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', host) }],
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
  preview: { headers },
})
