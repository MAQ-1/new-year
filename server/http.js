import { createHmac } from 'node:crypto'
import { LIMITS } from '../shared/rules.js'

export function answer(res, status, body, extra = {}) {
  res.statusCode = status
  for (const [k, v] of Object.entries({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', ...extra })) res.setHeader(k, v)
  res.end(JSON.stringify(body))
}
const first = (v) => String(Array.isArray(v) ? v[0] : v ?? '').split(',')[0].trim()
export const host = (req) => first(req.headers['x-forwarded-host']) || first(req.headers.host)

/** Only this site's own pages may post. Other sites are also stopped by the JSON content type, which browsers ask permission for. */
export function ownPage(req) {
  const site = req.headers['sec-fetch-site']; if (site && site !== 'same-origin') return false
  const origin = req.headers.origin; if (!origin || origin === 'null') return true
  try { return new URL(origin).host === host(req) } catch { return false }
}

/** Reads JSON with a size limit, whether Vercel has already read the body or not. */
export async function json(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return { error: 'invalid' }
  if (+(req.headers['content-length'] ?? 0) > LIMITS.body) return { error: 'too_large' }
  try {
    if ('body' in req) { const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; return Buffer.byteLength(JSON.stringify(b ?? null)) > LIMITS.body ? { error: 'too_large' } : { value: b } }
    const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > LIMITS.body) return { error: 'too_large' }; parts.push(c) }
    return { value: JSON.parse(Buffer.concat(parts).toString('utf8')) }
  } catch { return { error: 'invalid' } }
}

/** Stands for a visitor in the rate limits without revealing an address: a keyed hash that is never written to the sheet. */
export const visitor = (req) => createHmac('sha256', process.env.GOOGLE_SCRIPT_SECRET ?? 'local').update(first(req.headers['x-real-ip']) || first(req.headers['x-forwarded-for']) || req.socket?.remoteAddress || '-').digest('hex').slice(0, 24)

/** A first, per-instance limit. The lasting one is kept by Apps Script. */
export function limiter(max, ms) {
  const seen = new Map()
  return (key, now = Date.now()) => { if (seen.size > 5000) for (const [k, v] of seen) if (v.until < now) seen.delete(k); const s = seen.get(key); if (!s || s.until < now) { seen.set(key, { n: 1, until: now + ms }); return true } return ++s.n <= max }
}

/** APP_BASE_URL when it is set, otherwise the address the visitor is really using. */
export function baseUrl(req) {
  const set = process.env.APP_BASE_URL?.trim(); if (set) { try { const u = new URL(set); if (/^https?:$/.test(u.protocol)) return u.origin } catch { /* fall through */ } }
  const h = host(req); return `${/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(h) ? 'http' : 'https'}://${h}`
}

const STATUS = { rate: 429, not_found: 404, invalid: 400, too_large: 413, not_configured: 503, unavailable: 503 }
export const refuse = (res, code, extra) => answer(res, STATUS[code] ?? 503, { success: false, error: STATUS[code] ? code : 'unavailable', ...extra }, code === 'rate' ? { 'Retry-After': '600' } : {})
