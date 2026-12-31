import { MESSAGE } from './message.ts'
import type { Format } from './postcard.ts'

type Hooks = { go(): void; redo(): void; again(): void; sound(): boolean; letter(): void; closeLetter(): void; card(f: Format): Promise<Blob>; link(): string; compose(): void; skip(): void; tapDraw(): void; on: boolean }
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const NAMES: Record<Format, [string, string]> = { story: ['Story', 'tall, for phones'], square: ['Square', 'for posts'], wide: ['Wallpaper', 'wide, for a screen'] }

/** Drawn with the same uneven pencil as the icons in index.html. */
const ICON = {
  save: 'M12 3.800c-.1 3.800.1 7.300 0 11M7.300 10.700c1.900 1.200 3.300 2.600 4.700 4.500 1.200-1.900 2.700-3.400 4.600-4.600M4.600 16.500c-.1 1.500 0 2.600.2 3.700 4.700.3 9.700.3 14.500-.1.200-1.200.2-2.400.1-3.600',
  copy: 'M8.700 8.500c3.700-.2 7.400-.2 11.100 0 .2 3.800.2 7.600 0 11.300-3.700.2-7.400.2-11.100 0-.2-3.700-.2-7.500 0-11.300ZM15.500 5.600c0-.5 0-.9-.1-1.400-3.700-.2-7.400-.2-11.100 0-.2 3.700-.2 7.400 0 11.100.500.1 1 .1 1.500.1',
  share: 'M12 14.800c.1-3.800-.1-7.300 0-11M7.400 8.200C9.200 7 10.700 5.500 12 3.700c1.300 1.900 2.700 3.300 4.700 4.500M7.700 11.300c-1 0-1.900 0-2.700.1-.2 2.900-.2 5.800.1 8.700 4.600.3 9.200.3 13.800 0 .3-2.900.3-5.800.1-8.700-.9-.1-1.800-.1-2.800-.1',
  chat: 'M4 20c.5-1.500.8-2.800 1.100-4.200C2.400 11 5 4.900 10.800 4c5.400-.8 9.900 3.300 9.700 8.300-.3 5.600-6 9-11.400 6.900C7.400 19.500 5.800 19.800 4 20ZM8.700 10.600c2.200-.1 4.400-.1 6.600 0M8.800 13.700c1.500-.1 2.900-.1 4.300 0',
}
const drawn = (d: string) => { const n = 'http://www.w3.org/2000/svg', s = document.createElementNS(n, 'svg'), p = document.createElementNS(n, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s }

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
  private shut() { this.on($('keep'), false); this.back?.focus({ preventScroll: true }); const old = this.urls; this.urls = []; setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 60000) }
  private button(label: string, f: () => void, cls = 'tagbtn', icon = '') { const b = document.createElement('button'), t = document.createElement('span'); b.type = 'button'; b.className = cls; t.textContent = label; if (icon) b.append(drawn(icon)); b.append(t); b.addEventListener('click', f); return b }
  /** The button says what has happened for two seconds, then goes back to its own words. */
  private tell(b: HTMLButtonElement, t: string) { const e = b.querySelector('span')!; b.dataset.label ??= e.textContent!; e.textContent = t; clearTimeout(this.told.get(b)); this.told.set(b, window.setTimeout(() => { e.textContent = b.dataset.label! }, 2000)) }
  private told = new WeakMap<HTMLButtonElement, number>()
  private get site() { return `${location.origin}/` }
  private async copyLink(url: string, b?: HTMLButtonElement) { const ok = await copy(url); if (ok) { if (b) this.tell(b, 'Link copied!'); this.toast('Link copied. It’s ready when you are.') } return ok }

  /** Save, copy and share for one finished picture. The picture has to be ready before a press: browsers only allow copying and sharing straight from one. */
  private actions() {
    let file: File | null = null, url = ''; const row = document.createElement('div'), aside = document.createElement('p'); row.className = 'main acts'; aside.className = 'aside'; aside.setAttribute('role', 'status')
    const save = () => { if (!file) return; const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); aside.replaceChildren(); this.toast('Your picture is on its way to your downloads.') }
    const instead = (why: string, link = false) => { const l = link ? this.button('Copy link', async () => { if (!await this.copyLink(this.site, l!)) aside.replaceChildren(`The link is ${this.site}`) }, 'plainbtn') : null, said = document.createElement('span'); said.textContent = why; aside.replaceChildren(said, this.button(link ? 'Download' : 'Download it instead', save, 'plainbtn'), ...(l ? [l] : [])); aside.scrollIntoView({ block: 'nearest' }) }
    const copyIt = async () => {
      if (!file) return; aside.replaceChildren(); if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') { instead('This browser can’t copy pictures.'); return }
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]); this.tell(copyB, 'Image copied!'); this.toast('Image copied. Paste it wherever you like.') } catch (e) { instead((e as Error).name === 'NotAllowedError' ? 'The browser didn’t allow copying.' : 'The picture couldn’t be copied.') }
    }
    const share = async () => {
      if (!file) return; aside.replaceChildren(); const data = { files: [file] }; if (!navigator.share || !navigator.canShare?.(data)) { instead('This browser can’t share pictures.', true); return }
      // closing the share sheet, or pressing twice, is not a problem to report
      try { await navigator.share(data) } catch (e) { if (!['AbortError', 'InvalidStateError'].includes((e as Error).name)) instead('The picture couldn’t be shared.', true) }
    }
    const copyB = this.button('Copy image', () => void copyIt(), 'tagbtn', ICON.copy), all = [this.button('Save picture', save, 'tagbtn warm', ICON.save), copyB, this.button('Share', () => void share(), 'tagbtn', ICON.share)]; row.append(...all)
    const set = (blob: Blob | null, name = '') => { file = blob && new File([blob], name, { type: 'image/png' }); if (file) { url = URL.createObjectURL(file); this.urls.push(url) } else aside.replaceChildren(); all.forEach((b) => { b.disabled = !file }); return url }; set(null)
    return { row, aside, set }
  }

  private keep() {
    const b = this.sheet('Your little world'), shot = document.createElement('div'), img = new Image(), row = document.createElement('div'), { row: act, aside, set } = this.actions(); shot.className = 'shot'; row.className = 'formats'; img.alt = 'A postcard of your paper planet'; shot.append(img); b.append(shot, row, act, aside)
    // each format is photographed once, and one at a time, because they share the same planet
    const made = new Map<Format, Promise<Blob>>(); let last: Promise<unknown> = Promise.resolve(), turn = 0
    const make = (f: Format) => { let p = made.get(f); if (!p) { p = last.then(() => wait(30)).then(() => this.h.card(f)); last = p.catch(() => made.delete(f)); made.set(f, p) } return p }
    const pick = async (f: Format) => { const me = ++turn; row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.f === f))); shot.classList.add('wait'); set(null); try { const blob = await make(f); if (me !== turn) return; img.src = set(blob, `my-little-world-2027-${f}.png`); await img.decode().catch(() => {}) } catch { if (me === turn) this.toast('That picture didn’t come out. Please try once more.') } finally { if (me === turn) shot.classList.remove('wait') } }
    for (const f of Object.keys(NAMES) as Format[]) { const x = document.createElement('button'); x.dataset.f = f; const s = document.createElement('small'); s.textContent = NAMES[f][1]; x.append(NAMES[f][0], s); x.addEventListener('click', () => void pick(f)); row.append(x) } void pick('story')
  }
  /** One finished picture, to save, copy or share. */
  async picture(title: string, alt: string, name: string, make: () => Promise<Blob>) {
    const b = this.sheet(title), shot = document.createElement('div'), img = new Image(), { row, aside, set } = this.actions(); shot.className = 'shot wait'; img.alt = alt; shot.append(img); b.append(shot, row, aside); await wait(30)
    try { img.src = set(await make(), name); await img.decode().catch(() => {}) } catch { this.toast('That picture didn’t come out. Please try once more.') } finally { shot.classList.remove('wait') }
  }
  /** Passes on the address of this site. The visitor's own line goes along only if they ask for it. */
  private share() {
    const b = this.sheet('Pass it on'), link = document.createElement('input'), row = document.createElement('div'), chat = document.createElement('a'), mine = document.createElement('label'), box = document.createElement('input'), say = 'How was your 2026? Draw it in one line, and watch it become a little world. ❤️'
    link.readOnly = true; link.setAttribute('aria-label', 'Link'); link.addEventListener('focus', () => link.select()); row.className = 'main acts'; chat.className = 'tagbtn'; chat.target = '_blank'; chat.rel = 'noopener noreferrer'; chat.append(drawn(ICON.chat), 'WhatsApp')
    const fill = () => { link.value = box.checked ? this.h.link() : this.site; chat.href = `https://wa.me/?text=${encodeURIComponent(`${say}\n${link.value}`)}` }
    const copyB = this.button('Copy link', async () => { if (!await this.copyLink(link.value, copyB)) { link.focus(); link.select(); this.toast('Press and hold the link to copy it.') } }, 'tagbtn warm', ICON.copy); row.append(copyB, chat)
    if (navigator.share) row.append(this.button('Share', () => void navigator.share({ title: 'A Little World', text: say, url: link.value }).catch((e: Error) => { if (!['AbortError', 'InvalidStateError'].includes(e.name)) this.toast('Sharing didn’t open. You can copy the link instead.') }), 'tagbtn', ICON.share))
    const note = (t: string, s: string) => { const x = document.createElement('span'), h = document.createElement('b'), n = document.createElement('small'); h.textContent = t; n.textContent = s; x.append(h, n); return x }
    box.type = 'checkbox'; box.addEventListener('change', fill); mine.className = 'choice tick'; mine.append(box, note('Include my drawing', 'Your line travels inside the link itself. It is never uploaded.'))
    const send = this.button('', () => { this.shut(); this.h.compose() }, 'choice'); send.id = 'someone'; send.replaceChildren(note('Send someone my world', 'Write them a letter. They draw a world too, and the two meet.')); fill(); b.append(link, row, mine, send)
  }
}
export async function copy(t: string) { try { await navigator.clipboard.writeText(t); return true } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy') } catch { /* old browser */ } a.remove(); return ok } }
