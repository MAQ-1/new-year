// POST /api/worlds: seals one world and one message, and answers with its link.
import { checkLetter, checkWorld } from '../../shared/rules.js'
import { answer, baseUrl, json, limiter, ownPage, refuse, visitor } from '../../server/http.js'
import { save } from '../../server/store.js'

const allow = limiter(12, 600_000)

export default async function handler(req, res) {
  if (req.method !== 'POST') return answer(res, 405, { success: false, error: 'method' }, { Allow: 'POST' })
  if (!ownPage(req)) return answer(res, 403, { success: false, error: 'origin' })
  const { value: b, error } = await json(req); if (error) return refuse(res, error)
  const words = checkLetter(b); if (!words.ok) return refuse(res, 'invalid', { fields: words.fields })
  const world = checkWorld(b), requestId = b.requestId === undefined ? crypto.randomUUID() : b.requestId
  if (!world || typeof requestId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(requestId)) return refuse(res, 'invalid')
  const client = visitor(req); if (!allow(client)) return refuse(res, 'rate')
  try { const { id, shareUrl } = await save({ ...words.letter, ...world }, { requestId, client, baseUrl: baseUrl(req) }); return answer(res, 201, { success: true, id, shareUrl }) }
  catch (e) { return refuse(res, e?.code) }
}
