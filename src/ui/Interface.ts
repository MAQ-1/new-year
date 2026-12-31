import { GREETING, MESSAGE } from './message.ts'

const $ = (id: string) => document.getElementById(id)!
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
export const ICONS = {
  save: icon('<path d="M12 4v11m-4-4 4 4 4-4M5 20h14"/>'),
  share: icon('<path d="M12 15V4m-4 4 4-4 4 4M6 11H5v9h14v-9h-1"/>'),
}

type Choice = { label: string; soft?: boolean; icon?: string; act: () => void }

/** The few things that can be chosen, written as plain words in the dark. */
export class Choices {
  private root = $('ask')
  private key = ''
  show(key: string, list: Choice[]) {
    if (key === this.key) return
    this.key = key
    this.root.replaceChildren(...list.map((c) => {
      const b = document.createElement('button')
      b.type = 'button'
      if (c.icon) { b.innerHTML = c.icon; b.ariaLabel = b.title = c.label } else b.textContent = `[ ${c.label} ]`
      if (c.soft) b.className = 'soft'
      b.onclick = c.act
      return b
    }))
    this.root.classList.add('on')
  }
  hide() {
    if (!this.key) return
    this.key = ''
    this.root.classList.remove('on')
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }
}

/** The letter itself: ordinary, selectable, scrollable text that stays for as long as it is needed. */
export class Letter {
  private root: HTMLElement
  private watch: IntersectionObserver
  private star: HTMLButtonElement
  private due = 0
  open = false
  constructor(onshare: (b: HTMLButtonElement) => void, onstar: (x: number, y: number) => void) {
    const a = document.createElement('article')
    a.className = 'scroll'
    a.id = 'letter'
    a.tabIndex = 0
    a.setAttribute('aria-label', 'A New Year wish')
    a.hidden = true
    const inner = document.createElement('div')
    MESSAGE.forEach((t, i) => {
      const p = document.createElement(i === GREETING ? 'h2' : 'p')
      p.textContent = t
      if (i === GREETING) p.className = 'greeting'
      inner.append(p)
    })
    const foot = document.createElement('footer')
    const share = document.createElement('button')
    share.type = 'button'
    share.innerHTML = ICONS.share
    share.ariaLabel = share.title = 'Share this with someone'
    share.onclick = () => onshare(share)
    this.star = document.createElement('button')
    this.star.type = 'button'
    this.star.className = 'star'
    this.star.textContent = '*'
    this.star.ariaLabel = this.star.title = 'One last thing'
    this.star.onclick = () => {
      const b = this.star.getBoundingClientRect()
      onstar(b.left + b.width / 2, b.top + b.height / 2)
    }
    foot.append(share, this.star)
    inner.append(foot)
    a.append(inner)
    $('ui').append(a)
    this.root = a
    // Paragraphs appear as they are reached, a breath apart, and never leave again.
    const parts = [...inner.children] as HTMLElement[]
    this.watch = new IntersectionObserver((es) => {
      const now = performance.now()
      for (const e of es) {
        if (!e.isIntersecting) continue
        // Whoever jumps ahead finds everything above already written.
        for (const el of parts.slice(0, parts.indexOf(e.target as HTMLElement))) if (el.getBoundingClientRect().bottom < 0) { this.watch.unobserve(el); el.classList.add('on') }
        this.watch.unobserve(e.target)
        this.due = Math.max(this.due + 620, now)
        setTimeout(() => e.target.classList.add('on'), this.due - now)
      }
    }, { root: a, rootMargin: '0px 0px -7% 0px' })
  }
  show() {
    if (this.open) return
    this.open = true
    this.root.hidden = false
    this.root.scrollTop = 0
    this.due = performance.now() + 700
    void this.root.offsetWidth
    this.root.classList.add('on')
    this.root.querySelectorAll('p, h2, footer').forEach((e) => { e.classList.remove('on'); this.watch.observe(e) })
    this.root.focus({ preventScroll: true })
  }
  hide() {
    if (!this.open) return
    this.open = false
    this.root.classList.remove('on')
    this.watch.disconnect()
    setTimeout(() => { if (!this.open) this.root.hidden = true }, 1500)
  }
}

/** Sound and a way straight to the greeting, both out of the way until something has begun. */
export class Corner {
  private root = $('corner')
  private skip = document.createElement('button')
  private sound = document.createElement('button')
  constructor(onskip: () => void, onsound: () => boolean, on: boolean) {
    this.skip.type = this.sound.type = 'button'
    this.skip.textContent = 'skip to the wish'
    this.skip.onclick = onskip
    this.label(on)
    this.sound.onclick = () => this.label(onsound())
    this.root.append(this.skip, this.sound)
  }
  private label(on: boolean) {
    this.sound.textContent = on ? 'sound on' : 'sound off'
    this.sound.setAttribute('aria-pressed', String(on))
  }
  set(visible: boolean, skippable: boolean) {
    this.root.classList.toggle('on', visible)
    this.skip.style.visibility = skippable ? 'visible' : 'hidden'
  }
}

export const share = async (button: HTMLButtonElement) => {
  const url = location.origin + location.pathname
  if (navigator.share) {
    try { await navigator.share({ title: document.title, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  let ok = true
  try { await navigator.clipboard.writeText(url) } catch { ok = false }
  const note = document.createElement('span')
  note.className = 'note'
  note.setAttribute('role', 'status')
  note.textContent = ok ? 'link copied' : url
  button.after(note)
  setTimeout(() => note.remove(), ok ? 2200 : 9000)
}
