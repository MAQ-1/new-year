// GET /api/worlds/:id: one active world, and nothing about any other.
import { ID, checkLetter, checkWorld } from '../../shared/rules.js'
import { answer, limiter, refuse, visitor } from '../../server/http.js'
import { find } from '../../server/store.js'

const allow = limiter(60, 60_000)

export default async function handler(req, res) {
  if (req.method !== 'GET') return answer(res, 405, { success: false, error: 'method' }, { Allow: 'GET' })
  const id = String(req.query?.id ?? new URL(req.url, 'http://x').pathname.split('/').pop())
  // missing, disabled and malformed all look the same from outside
  if (!ID.test(id)) return refuse(res, 'not_found')
  if (!allow(visitor(req))) return refuse(res, 'rate')
  try {
    const row = await find(id), words = checkLetter(row), world = checkWorld(row); if (!words.ok || !world) return refuse(res, 'not_found')
    return answer(res, 200, { success: true, world: { id, ...words.letter, ...world } })
  } catch (e) { return refuse(res, e?.code) }
}
