// Where sent worlds are kept. Today that is a Google Sheet behind an Apps Script web app; to move to a database,
// replace this file and keep `save`, `find` and `leave`.
export class StoreError extends Error {
  /** @param {string} code one of: not_configured, unavailable, rate, not_found, invalid */
  constructor(code) { super(code); this.code = code }
}

function settings() {
  const url = process.env.GOOGLE_SCRIPT_URL?.trim(), secret = process.env.GOOGLE_SCRIPT_SECRET?.trim(); if (!url || !secret) throw new StoreError('not_configured')
  let u; try { u = new URL(url) } catch { throw new StoreError('not_configured') }
  const google = u.protocol === 'https:' && u.hostname === 'script.google.com' && u.pathname.endsWith('/exec'), local = u.hostname === '127.0.0.1' || u.hostname === 'localhost'
  if (!google && !local) throw new StoreError('not_configured')
  return { url, secret }
}
const CODES = new Set(['rate', 'not_found', 'invalid'])

/** The secret travels in the request body, because Apps Script cannot read headers and addresses end up in logs. */
async function ask(action, data) {
  const { url, secret } = settings()
  // a second try is safe: Apps Script recognises a repeated requestId and answers with the first result
  for (const [i, ms] of [14_000, 12_000].entries()) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, action, ...data }), redirect: 'follow', signal: AbortSignal.timeout(ms) })
      const text = await r.text(); let a = null; try { a = JSON.parse(text) } catch { /* a Google error or sign-in page */ }
      if (a?.ok === true) return a
      if (CODES.has(a?.code)) throw new StoreError(a.code)
      // only the kind of failure is logged, never what was sent or received
      console.error(`[worlds] ${action} attempt ${i + 1}: ${a ? `script answered ${String(a.code).slice(0, 24)}` : `no JSON, status ${r.status}`}`)
      if (a?.code === 'unauthorized' || a?.code === 'not_configured' || a?.code === 'sheet_layout') break
    } catch (e) { if (e instanceof StoreError) throw e; console.error(`[worlds] ${action} attempt ${i + 1}: ${e?.name ?? 'error'}`) }
  }
  throw new StoreError('unavailable')
}

/** @returns {Promise<{ id: string, shareUrl: string }>} */
export const save = async (world, { requestId, client, baseUrl }) => { const { id, shareUrl } = await ask('create', { world, requestId, client, baseUrl }); return { id, shareUrl } }
/** A message for the owner: a row in a worksheet of its own, with no ID and no link. */
export async function leave(note, { requestId, client }) {
  try { await ask('note', { note, requestId, client }) } catch (e) {
    // the function has already applied the same checks, so this refusal means the deployed script is older than the site
    if (e?.code !== 'invalid') throw e; console.error('[notes] the script does not accept messages yet: deploy the new version of Code.gs'); throw new StoreError('not_configured')
  }
}
export const find = async (id) => (await ask('get', { id })).world
