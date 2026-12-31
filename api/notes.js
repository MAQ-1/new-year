// POST /api/notes: a few words for the site's owner. They go into the private sheet; there is no link and no way to read them back.
import { checkNote } from '../shared/rules.js'
import { answer, json, limiter, ownPage, refuse, visitor } from '../server/http.js'
import { leave } from '../server/store.js'

const allow = limiter(12, 600_000)

export default async function handler(req, res) {
  if (req.method !== 'POST') return answer(res, 405, { success: false, error: 'method' }, { Allow: 'POST' })
  if (!ownPage(req)) return answer(res, 403, { success: false, error: 'origin' })
  const { value: b, error } = await json(req); if (error) return refuse(res, error)
  const words = checkNote(b); if (!words.ok) return refuse(res, 'invalid', { fields: words.fields })
  const requestId = b.requestId === undefined ? crypto.randomUUID() : b.requestId; if (typeof requestId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(requestId)) return refuse(res, 'invalid')
  const client = visitor(req); if (!allow(client)) return refuse(res, 'rate')
  try { await leave(words.note, { requestId, client }); return answer(res, 201, { success: true }) }
  catch (e) { return refuse(res, e?.code) }
}
