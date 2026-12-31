import { defineConfig } from 'vite'

// Link previews need an absolute image address. Vercel provides the production domain at build time.
const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')

export default defineConfig({
  plugins: [{ name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', host) }],
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
})
