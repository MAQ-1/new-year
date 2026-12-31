import { readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { type Connect, type Plugin, defineConfig, loadEnv } from 'vite'

// Link previews need an absolute image address. Vercel provides the production domain at build time.
const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')

// The local preview answers with the same security headers as the real site, so problems show up here first.
const live = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const headers = Object.fromEntries(live.headers.at(-1)!.headers.map((h) => [h.key, h.value]))

/** Personal links (/w/...) get their own copy of the page: the same site, but with a preview that says nothing private and a request not to be indexed. */
const personal = (html: string) => html
  .replace('<title>A Little World</title>', '<title>A little world for you</title>\n    <meta name="robots" content="noindex, nofollow, noarchive" />')
  .replace(/(<meta name="description" content=")[^"]*/, '$1Someone made a little world for you.')
  .replace(/(<meta property="og:title" content=")[^"]*/, '$1Someone made a little world for you.')
  .replace(/(<meta property="og:description" content=")[^"]*/, '$1Open it when you have a moment.')

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>
/** Runs the functions in api/ during `npm run dev` and `npm run preview`, the way Vercel runs them online. */
const api: Connect.NextHandleFunction = (req, res, next) => {
  const path = req.url?.split('?')[0] ?? ''; if (!/^\/api\//.test(path)) return next()
  const file = path === '/api/notes' ? './api/notes.js' : path === '/api/worlds' ? './api/worlds/index.js' : /^\/api\/worlds\/[^/]+$/.test(path) ? './api/worlds/[id].js' : ''; if (!file) { res.statusCode = 404; res.end(); return }
  import(new URL(file, import.meta.url).href).then((m: { default: Handler }) => m.default(req, res)).catch(next)
}
const site: Plugin = {
  name: 'little-world', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', host),
  configResolved(c) { for (const [k, v] of Object.entries(loadEnv(c.mode, c.root, ['GOOGLE_SCRIPT_', 'APP_BASE_URL']))) process.env[k] ??= v },
  configureServer(s) { s.middlewares.use(api) }, configurePreviewServer(s) { s.middlewares.use(api) },
  writeBundle(o) { writeFileSync(`${o.dir}/w.html`, personal(readFileSync(`${o.dir}/index.html`, 'utf8'))) },
}

export default defineConfig({
  plugins: [site],
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
  preview: { headers },
})
