import { MESSAGE } from './message.ts'
import type { Format } from './postcard.ts'

type Hooks = { go(): void; redo(): void; again(): void; sound(): boolean; letter(): void; closeLetter(): void; card(f: Format): Promise<Blob>; link(): string; skip(): void; tapDraw(): void; on: boolean }
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const NAMES: Record<Format, [string, string]> = { story: ['Story', 'tall, for phones'], square: ['Square', 'for posts'], wide: ['Wallpaper', 'wide, for a screen'] }

/** Everything made of words. The world itself is on the canvas behind it. */
export class Interface {
  private h: Hooks; private cap = $('caption'); private wish = $('wish'); private timer = 0; private back: HTMLElement | null = null; private urls: string[] = []; private busy = 0
  constructor(h: Hooks) {
    this.h = h; const on = (id: string, f: () => void) => $(id).addEventListener('click', f)
    on('go', h.go); on('redo', h.redo); on('again', h.again); on('open', h.letter); on('close', h.closeLetter); on('skip', h.skip); on('tapdraw', h.tapDraw); on('save', () => this.keep()); on('share', () => this.share())
    const s = $('sound'), show = (v: boolean) => { s.setAttribute('aria-pressed', String(v)); s.title = v ? 'Sound on' : 'Sound off' }; show(h.on); on('sound', () => show(h.sound()))
    const text = () => MESSAGE.map((p) => { const e = document.createElement('p'); p.split('\n').forEach((l, i) => { if (i) e.append(document.createElement('br')); e.append(l) }); return e })
    const first = text(); first[0]!.className = 'dear'; first[11]!.className = 'hny'; $('letter').querySelector('article')!.append(...first); $('plain').querySelector('article')!.append(...text())
    const k = $('keep'); k.addEventListener('click', (e) => { if (e.target === k) this.shut() }); k.querySelector('.x')!.addEventListener('click', () => this.shut())
    addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (k.classList.contains('on')) this.shut(); else if ($('letter').classList.contains('on')) h.closeLetter() })
  }
  on(e: HTMLElement, v: boolean) { e.classList.toggle('on', v); if (e.hasAttribute('inert') || !v) e.toggleAttribute('inert', !v) }
  tools(v: boolean) { this.on($('tools'), v); if (v) document.body.classList.add('drew') }
  film(v: boolean) { document.body.classList.toggle('film', v) }
  caption(t: string | null) { clearTimeout(this.timer); const c = this.cap; if (!t) { c.classList.remove('on'); return } if (c.classList.contains('on')) { c.classList.remove('on'); this.timer = window.setTimeout(() => { c.textContent = t; c.classList.add('on') }, 170) } else { c.textContent = t; void c.offsetWidth; c.classList.add('on') } }
  /** Draws the film's words once, too faint to see, so their first real appearance costs nothing. */
  warm() { const s = $('skip'), c = this.cap; if (c.classList.contains('on')) return; c.textContent = 'The unexpected turns.'; c.setAttribute('aria-hidden', 'true'); c.classList.add('warm'); s.classList.add('warm'); setTimeout(() => { c.classList.remove('warm'); s.classList.remove('warm'); c.removeAttribute('aria-hidden'); if (!c.classList.contains('on')) c.textContent = '' }, 500) }
  greeting(n: number) { this.wish.dataset.n = String(n); this.wish.classList.add('on') }
  arrived() { this.greeting(3); this.on($('actions'), true) }
  panel(away: boolean) { document.body.classList.toggle('reading', away); $('actions').toggleAttribute('inert', away) }
  /** The part of the letter that is on screen: where the 3D sheet has to land. */
  letterBox(): DOMRect { const l = $('letter'); l.querySelector('.scroll')!.scrollTop = 0; const r = l.querySelector('article')!.getBoundingClientRect(); return new DOMRect(r.left, r.top, r.width, Math.min(r.height, innerHeight - r.top)) }
  letter(v: boolean, from = 'open') { this.on($('letter'), v); if (v) { this.back = $(from); $('close').focus({ preventScroll: true }) } else this.back?.focus({ preventScroll: true }) }
  async veil(v: boolean) { $('veil').classList.toggle('on', v); await wait(v ? 480 : 60) }
  reset() { this.wish.classList.remove('on'); delete this.wish.dataset.n; this.on($('actions'), false); $('actions').setAttribute('inert', ''); document.body.classList.remove('film', 'reading', 'drew'); this.caption(null) }
  toast(t: string) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.busy); this.busy = window.setTimeout(() => e.classList.remove('on'), 2600) }
  trouble() { document.body.classList.add('plain') }

  private sheet(title: string): HTMLElement { const k = $('keep'), b = k.querySelector<HTMLElement>('.body')!; k.setAttribute('aria-label', title); b.replaceChildren(); const h = document.createElement('h3'); h.textContent = title; b.append(h); this.back = document.activeElement as HTMLElement; this.on(k, true); k.querySelector<HTMLElement>('.x')!.focus({ preventScroll: true }); return b }
  private shut() { this.on($('keep'), false); this.back?.focus({ preventScroll: true }); setTimeout(() => { this.urls.forEach((u) => URL.revokeObjectURL(u)); this.urls = [] }, 60000) }
  private button(label: string, f: () => void, cls = 'tagbtn') { const b = document.createElement('button'); b.className = cls; b.textContent = label; b.addEventListener('click', f); return b }

  private keep() {
    const b = this.sheet('Your little world'), shot = document.createElement('div'), img = new Image(), row = document.createElement('div'), act = document.createElement('div'); shot.className = 'shot'; row.className = 'formats'; act.className = 'main'; img.alt = 'A postcard of your paper planet'; shot.append(img); b.append(shot, row, act)
    let file: File | null = null, url = '', turn = 0
    const pick = async (f: Format) => { const me = ++turn; row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.f === f))); shot.classList.add('wait'); await wait(30); try { const blob = await this.h.card(f); if (me !== turn) return; file = new File([blob], `my-little-world-2027-${f}.png`, { type: 'image/png' }); url = URL.createObjectURL(blob); this.urls.push(url); img.src = url; await img.decode().catch(() => {}); shot.classList.remove('wait'); act.replaceChildren(this.button('Save picture', save)); if (navigator.canShare?.({ files: [file] })) act.append(this.button('Send it to someone', () => void send(), 'tagbtn warm')) } catch { shot.classList.remove('wait'); this.toast('That picture didn’t come out. Please try once more.') } }
    const save = () => { const a = document.createElement('a'); a.href = url; a.download = file!.name; document.body.append(a); a.click(); a.remove(); this.toast('Saved. Keep it somewhere nice.') }
    const send = async () => { try { await navigator.share({ files: [file!] }) } catch (e) { if ((e as Error).name !== 'AbortError') save() } }
    for (const f of Object.keys(NAMES) as Format[]) { const x = document.createElement('button'); x.dataset.f = f; const s = document.createElement('small'); s.textContent = NAMES[f][1]; x.append(NAMES[f][0], s); x.addEventListener('click', () => void pick(f)); row.append(x) } void pick('story')
  }
  /** One finished picture, to save or to send. */
  async picture(title: string, alt: string, name: string, make: () => Promise<Blob>) {
    const b = this.sheet(title), shot = document.createElement('div'), img = new Image(), act = document.createElement('div'); shot.className = 'shot wait'; act.className = 'main'; img.alt = alt; shot.append(img); b.append(shot, act); await wait(30)
    try {
      const blob = await make(), file = new File([blob], name, { type: 'image/png' }), url = URL.createObjectURL(blob), save = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); this.toast('Saved. Keep it somewhere nice.') }
      this.urls.push(url); img.src = url; await img.decode().catch(() => {}); act.append(this.button('Save picture', save)); if (navigator.canShare?.({ files: [file] })) act.append(this.button('Send it to someone', () => void navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== 'AbortError') save() }), 'tagbtn warm'))
    } catch { this.toast('That picture didn’t come out. Please try once more.') } finally { shot.classList.remove('wait') }
  }
  private share() {
    const b = this.sheet('Pass it on'), send = async () => { const url = this.h.link(), data = { title: 'A Little World', text: 'I drew my 2026 in one line, and it turned into this little world.', url }; if (navigator.share) { try { await navigator.share(data); this.shut(); return } catch (e) { if ((e as Error).name === 'AbortError') return } } this.toast((await copy(url)) ? 'Link copied.' : 'Copy the link from the address below.'); if (!(b.querySelector('input'))) { const i = document.createElement('input'); i.readOnly = true; i.value = url; i.setAttribute('aria-label', 'Link'); b.append(i); i.select() } else b.querySelector('input')!.value = url }
    const opt = (label: string, note: string) => { const x = this.button('', () => void send(), 'choice'), s = document.createElement('small'), t = document.createElement('b'); t.textContent = label; s.textContent = note; x.append(t, s); return x }
    b.append(opt('Share my little world', 'Your line travels inside the link itself. It is never uploaded.'))
  }
}
export async function copy(t: string) { try { await navigator.clipboard.writeText(t); return true } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy') } catch { /* old browser */ } a.remove(); return ok } }
