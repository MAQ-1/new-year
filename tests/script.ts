// Runs the real apps-script/Code.gs against a pretend Google Sheet, so every test exercises the code you paste into Google.
// The sheet copies the behaviour that matters: "=..." becomes a formula, a leading apostrophe means text, numbers lose their text form.
import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

type Cell = { v: unknown; f: string }
const none = (): Cell => ({ v: '', f: '' })
class Sheet {
  rows: Cell[][] = []; formats = new Map<string, string>(); validations: string[] = []; max = 1000; frozen = 0
  /** Pretends the apostrophe is not understood, to test the second way of storing text. */
  literal = false; private name: string
  constructor(name: string) { this.name = name }
  getName() { return this.name } getMaxRows() { return this.max } getMaxColumns() { return 26 } insertRowsAfter(_: number, n: number) { this.max += n } insertColumnsAfter() {} setFrozenRows(n: number) { this.frozen = n }
  getLastRow() { let n = this.rows.length; while (n && this.rows[n - 1]!.every((c) => c.v === '' && !c.f)) n--; return n }
  put(r: number, c: number, v: unknown) {
    const row = (this.rows[r - 1] ??= []), text = this.formats.get(`${r},${c}`) === '@'; for (let i = 0; i < c; i++) row[i] ??= none()
    if (typeof v !== 'string' || text) row[c - 1] = { v, f: '' }
    else if (v.startsWith("'") && !this.literal) row[c - 1] = { v: v.slice(1), f: '' }
    else if (/^[=+]/.test(v)) row[c - 1] = { v: '#RAN!', f: v }
    else row[c - 1] = { v: v !== '' && !Number.isNaN(+v) ? +v : v, f: '' }
  }
  getRange(r: number, c: number, h = 1, w = 1) {
    const all = (f: (r: number, c: number) => void) => { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) f(r + i, c + j) }, read = (f: (c: Cell) => unknown) => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => f(this.rows[r - 1 + i]?.[c - 1 + j] ?? none())))
    const range = {
      getValues: () => read((x) => x.v), getFormulas: () => read((x) => x.f), getRow: () => r, setFontWeight: () => range,
      setValues: (v: unknown[][]) => { if (v.length !== h || v.some((x) => x.length !== w)) throw new Error('size'); all((i, j) => this.put(i, j, v[i - r]![j - c])); return range }, setNumberFormat: (f: string) => { all((i, j) => this.formats.set(`${i},${j}`, f)); return range },
      clearContent: () => { all((i, j) => { const row = this.rows[i - 1]; if (row) row[j - 1] = none() }); return range }, setDataValidation: () => { this.validations.push(`${r},${c}`); return range },
      createTextFinder: (t: string) => { const o = { matchEntireCell: () => o, matchCase: () => o, findNext: () => { for (let i = 0; i < h; i++) if (String(this.rows[r - 1 + i]?.[c - 1]?.v ?? '') === t) return this.getRange(r + i, c); return null } }; return o },
    }
    return range
  }
}

export const SECRET = 'test-secret-0123456789'
export function script(secret: string | null = SECRET) {
  const sheets = new Map<string, Sheet>(), cache = new Map<string, { v: string; until: number }>(), props = new Map<string, string>(), log: string[] = [], state = { now: 0, locked: false, calls: 0, down: false, stall: 0 }
  if (secret) props.set('GOOGLE_SCRIPT_SECRET', secret)
  const book = { getSheetByName: (n: string) => sheets.get(n) ?? null, insertSheet: (n: string) => { const s = new Sheet(n); sheets.set(n, s); return s } }, clock = () => Date.now() + state.now
  const rule = { requireValueInList: () => rule, setAllowInvalid: () => rule, build: () => ({}) }
  const world = vm.createContext({
    console: { log: (t: string) => log.push(t), error: (t: string) => log.push(t) }, SpreadsheetApp: { getActiveSpreadsheet: () => book, flush() {}, newDataValidation: () => rule },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => void props.set(k, v) }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => { const c = cache.get(k); return c && c.until > clock() ? c.v : null }, put: (k: string, v: string, s: number) => void cache.set(k, { v, until: clock() + s * 1000 }) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => (state.locked ? false : (state.locked = true)), releaseLock: () => { state.locked = false } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, getUuid: () => randomUUID(), computeDigest: (_: number, t: string) => [...new Int8Array(createHash('sha256').update(t).digest())], base64Encode: (b: number[]) => Buffer.from(Int8Array.from(b).buffer).toString('base64'), formatDate: (d: Date, z: string) => { if (z !== 'Asia/Kolkata') throw new Error('zone'); return new Date(+d + 19800000).toISOString().slice(0, 19) + '+05:30' } },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (t: string) => { const o = { text: t, setMimeType: () => o }; return o } },
  })
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), world)
  const g = world as unknown as { doPost(e: unknown): { text: string }; setup(): void; HEADERS: string[] }
  return { sheets, props, log, state, HEADERS: g.HEADERS, setup: () => g.setup(), messages: () => sheets.get('Messages')!, raw: (contents: string) => JSON.parse(g.doPost({ postData: { contents } }).text), post: (b: unknown) => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(b) } }).text) }
}
export type Script = ReturnType<typeof script>

/** Serves it the way Google does: the answer to a POST is a redirect to a one-time address that must be fetched with GET. */
export async function serve(s: Script, port = 0) {
  const kept = new Map<string, string>()
  const server = createServer(async (req, res) => {
    const path = req.url ?? ''
    if (path.startsWith('/echo/')) { if (req.method !== 'GET') { res.statusCode = 405; return res.end() } res.setHeader('Content-Type', 'application/json'); return res.end(kept.get(path) ?? '{}') }
    const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer); const body = Buffer.concat(parts).toString()
    // the browser tests steer this pretend Google through /control
    if (path === '/control') { const c = JSON.parse(body || '{}'); if ('down' in c) s.state.down = c.down; if ('wait' in c) s.state.now += c.wait * 1000; if (c.status) s.messages().put(c.status[0], 6, c.status[1]); return res.end(JSON.stringify(c.notes ? (s.sheets.get('Messages to me')?.rows ?? []).map((r) => r.map((x) => x.v)) : s.sheets.has('Messages') ? s.messages().rows.map((r) => r.map((x) => x.v)) : [])) }
    s.state.calls++; if (s.state.down) { res.statusCode = 200; res.setHeader('Content-Type', 'text/html'); return res.end('<html>Sorry, unable to open the file at this time.</html>') }
    if (s.state.stall) await new Promise((r) => setTimeout(r, s.state.stall))
    const at = `/echo/${randomUUID()}`; kept.set(at, JSON.stringify(s.raw(body))); res.statusCode = 302; res.setHeader('Location', at); res.end()
  })
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r)); const a = server.address() as { port: number }
  return { url: `http://127.0.0.1:${a.port}/exec`, close: () => { server.closeAllConnections(); server.close() } }
}
