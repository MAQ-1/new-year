import { type Field, type Left, type Saved, type Words, ID, LIMITS, checkLetter, count } from '../../shared/rules.js'
import { $, copy } from '../ui/interface.ts'

export type Arrived = Words & Saved
export class MailError extends Error { code: string; constructor(code: string) { super(code); this.code = code } }

/** The identifier in /w/:id. Anything after /w/ counts as a personal link; `null` means this is the ordinary site. */
export const guestId = () => { const m = /^\/w\/([^/]*)\/?$/.exec(location.pathname); return m ? m[1]! : null }

async function talk(path: string, init: RequestInit, ms: number): Promise<Record<string, unknown>> {
  let r: Response; try { r = await fetch(path, { ...init, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(ms) }) } catch { throw new MailError('offline') }
  const b = await r.json().catch(() => null) as Record<string, unknown> | null; if (!r.ok || b?.success !== true) throw new MailError(typeof b?.error === 'string' ? b.error : 'unavailable'); return b
}
/** Fulfils only once the sheet has confirmed the row. */
export async function post(words: Words, world: Saved, requestId: string): Promise<string> { const b = await talk('/api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...words, ...world, requestId }) }, 40_000); if (typeof b.shareUrl !== 'string' || !/^https?:\/\//.test(b.shareUrl)) throw new MailError('unavailable'); return b.shareUrl }
/** A message for the owner. Fulfils only once the sheet has confirmed the row. */
export async function postNote(note: Left, requestId: string): Promise<void> { await talk('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...note, requestId }) }, 40_000) }
export async function fetchWorld(id: string): Promise<Arrived> { if (!ID.test(id)) throw new MailError('not_found'); return (await talk(`/api/worlds/${id}`, {}, 32_000)).world as Arrived }

const TROUBLE: Record<string, string> = {
  offline: 'It couldn’t leave: there seems to be no connection. Your words are still here. Please try again.', rate: 'That’s a lot of letters at once. Your words are still here. Please try again in ten minutes.',
  not_configured: 'Sending isn’t available right now. Your words are still here, and so is your world.', invalid: 'Something in this letter couldn’t be sent. Please check it and try again.',
}
export const trouble = (code: string) => TROUBLE[code] ?? 'The post didn’t go through. Your words are still here. Please try again.'
const FIELDS: Record<Field, { empty: string; long: string }> = {
  senderName: { empty: 'Who is it from?', long: `Up to ${LIMITS.name} characters, please.` }, receiverName: { empty: 'Who is it for?', long: `Up to ${LIMITS.name} characters, please.` }, message: { empty: 'Write them a few words.', long: `Up to ${LIMITS.message} characters, please.` },
}

type Hooks = { submit(w: Words): void; back(): void; done(): void; create(): void; close(): void; again(): void; save(): void; original(): void; toast(t: string): void }
/** The words around a sent world: the form, the finished link, the welcome, the last screen and the letter itself. Whatever someone typed is only ever set as plain text. */
export class Mail {
  private form = $('post').querySelector('form')!; private url = ''
  constructor(h: Hooks) {
    const on = (id: string, f: () => void) => $(id).addEventListener('click', f)
    this.form.addEventListener('submit', (e) => { e.preventDefault(); const r = checkLetter(this.words()); this.mark(r.ok ? {} : r.fields); if (r.ok) h.submit(r.letter); else this.box(Object.keys(r.fields)[0] as Field).focus() })
    this.form.addEventListener('input', (e) => { const f = (e.target as HTMLInputElement).name as Field; if (this.box(f).getAttribute('aria-invalid') === 'true') { const r = checkLetter(this.words()); this.mark(r.ok ? {} : r.fields, f) } if (f === 'message') this.count() }); this.count()
    on('unpost', h.back); on('unsent', h.done); on('mine', h.create); on('closetheirs', h.close); on('xtheirs', h.close); on('readagain', h.again); on('keepours', h.save); on('original', h.original); on('another', () => location.assign('/')); on('retry', () => location.reload())
    on('copylink', async () => { if (await copy(this.url)) h.toast('Link copied. It’s ready when you are.'); else { const i = $<HTMLInputElement>('link'); i.focus(); i.select(); h.toast('Press and hold the link to copy it.') } }); $('link').addEventListener('focus', () => $<HTMLInputElement>('link').select())
    $('native').hidden = !navigator.share; on('native', () => void navigator.share({ title: 'A Little World', text: 'I made a little world for you. 🌍\nOpen this when you have a moment ❤️', url: this.url }).catch(() => {}))
    addEventListener('keydown', (e) => { if (e.key !== 'Escape' || $('keep').classList.contains('on')) return; if ($('post').classList.contains('on')) h.back(); else if ($('theirs').classList.contains('on')) h.close() })
  }
  private box(f: Field) { return this.form.elements.namedItem(f) as HTMLInputElement | HTMLTextAreaElement }
  private words(): Words { return { senderName: this.box('senderName').value, receiverName: this.box('receiverName').value, message: this.box('message').value } }
  private count() { const n = count(this.box('message').value.trim()), e = $('left'); e.textContent = `${n} / ${LIMITS.message}`; e.classList.toggle('over', n > LIMITS.message) }
  private mark(bad: Partial<Record<Field, 'empty' | 'long'>>, only?: Field) { for (const f of only ? [only] : (Object.keys(FIELDS) as Field[])) { const w = bad[f], b = this.box(f); b.setAttribute('aria-invalid', String(!!w)); (this.form.querySelector(`#${b.getAttribute('aria-describedby')!.split(' ')[0]}`) as HTMLElement).textContent = w ? FIELDS[f][w] : '' } }
  private set(id: string, v: boolean) { const e = $(id); e.classList.toggle('on', v); e.toggleAttribute('inert', !v) }
  /** Where a paper sheet has to land so that it becomes this page. */
  private rect(id: string) { const e = $(id); e.querySelector('.scroll')!.scrollTop = 0; const r = e.querySelector('article')!.getBoundingClientRect(); return new DOMRect(r.left, r.top, r.width, Math.min(r.height, innerHeight - r.top)) }
  formBox() { return this.rect('post') }
  letterBox() { return this.rect('theirs') }

  write(v: boolean, code?: string) { this.set('post', v); if (!v) return; const s = this.form.querySelector('.sorry')!; s.textContent = code ? trouble(code) : ''; if (code) s.scrollIntoView({ block: 'center' }); else if (matchMedia('(pointer: fine)').matches) (['senderName', 'receiverName', 'message'] as Field[]).map((f) => this.box(f)).find((b) => !b.value)?.focus({ preventScroll: true }) }
  sealing(t: string) { const e = $('sealing'); if (t) e.textContent = t; e.classList.toggle('on', !!t) }
  sent(url: string | null) {
    this.set('sent', !!url); if (!url) return; this.url = url; $<HTMLInputElement>('link').value = url
    $<HTMLAnchorElement>('whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`I made a little world for you. 🌍\nOpen this when you have a moment ❤️\n${url}`)}`
    // the next letter is for someone else
    this.box('receiverName').value = this.box('message').value = ''; this.count(); $('copylink').focus({ preventScroll: true })
  }
  hello(w: Words | null) { if (w) { $('hello').querySelector('h2')!.textContent = `Hey, ${w.receiverName}!`; $('hello').classList.toggle('lengthy', Math.max(count(w.receiverName), count(w.senderName)) > 18); $('hello').querySelector('p')!.textContent = `${w.senderName} saved a little space for you in their world.`; const a = $('theirs').querySelector('article')!, put = (c: string, t: string) => { a.querySelector(c)!.textContent = t }; put('.dear', `Dear ${w.receiverName},`); put('.body', w.message); put('.from', `— ${w.senderName}`) } this.set('hello', !!w) }
  meet(n: number) { const e = $('meet'); e.classList.add('on'); e.dataset.n = String(n) }
  together(v: boolean) { const e = $('meet').querySelector('.end')!; if (v) this.meet(3); e.classList.toggle('on', v); e.toggleAttribute('inert', !v) }
  letter(v: boolean) { this.set('theirs', v); if (v) $('theirs').querySelector<HTMLElement>('.scroll')!.focus({ preventScroll: true }); else $('readagain').focus({ preventScroll: true }) }
  /** The link leads nowhere, or the post office is closed for the moment. */
  gone(code: string) { const e = $('gone'), lost = code === 'not_found'; e.querySelector('h2')!.textContent = lost ? 'This little world is no longer available.' : 'This little world couldn’t be reached just now.'; e.querySelector('p')!.textContent = lost ? '' : 'It is probably still there. Please try again in a moment.'; $('retry').hidden = lost; e.classList.add('on') }
}
