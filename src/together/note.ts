import { type Left, LIMITS, checkNote, count } from '../../shared/rules.js'
import { $ } from '../ui/interface.ts'
import { trouble } from './mail.ts'

type Hooks = { submit(n: Left): void; back(): void; done(): void }
/** The page on which a visitor leaves a few words for the owner of this site, and the thank you afterwards. Nothing here ever makes a link. */
export class Note {
  private page = $('note'); private form = this.page.querySelector('form')!; private name = this.form.querySelector('input')!; private text = this.form.querySelector('textarea')!
  constructor(h: Hooks) {
    this.form.addEventListener('submit', (e) => { e.preventDefault(); const r = checkNote(this.words()); this.mark(r.ok ? {} : r.fields); if (r.ok) h.submit(r.note); else (r.fields.senderName ? this.name : this.text).focus() })
    this.form.addEventListener('input', () => { this.count(); if (this.form.querySelector('[aria-invalid=true]')) { const r = checkNote(this.words()); this.mark(r.ok ? {} : r.fields) } }); this.count()
    $('unnote').addEventListener('click', h.back); $('unkept').addEventListener('click', h.done)
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.page.classList.contains('on')) h.back() })
  }
  private words(): Left { return { senderName: this.name.value, message: this.text.value } }
  private count() { const n = count(this.text.value.trim()), e = $('noteleft'); e.textContent = `${n} / ${LIMITS.message}`; e.classList.toggle('over', n > LIMITS.message) }
  private mark(bad: Partial<Record<keyof Left, 'empty' | 'long'>>) {
    this.name.setAttribute('aria-invalid', String(!!bad.senderName)); $('n1').textContent = bad.senderName ? `Up to ${LIMITS.name} characters, please.` : ''
    this.text.setAttribute('aria-invalid', String(!!bad.message)); $('n2').textContent = bad.message ? (bad.message === 'empty' ? 'Write a few words first.' : `Up to ${LIMITS.message} characters, please.`) : ''
  }
  private set(e: HTMLElement, v: boolean) { e.classList.toggle('on', v); e.toggleAttribute('inert', !v) }
  /** Where the paper sheet has to land so that it becomes this page. */
  formBox() { this.page.querySelector('.scroll')!.scrollTop = 0; const r = this.page.querySelector('article')!.getBoundingClientRect(); return new DOMRect(r.left, r.top, r.width, Math.min(r.height, innerHeight - r.top)) }
  write(v: boolean, code?: string) { this.set(this.page, v); if (!v) return; const s = this.form.querySelector('.sorry')!; s.textContent = code ? trouble(code) : ''; if (code) s.scrollIntoView({ block: 'center' }); else if (matchMedia('(pointer: fine)').matches) this.text.focus({ preventScroll: true }) }
  /** Shown only once the sheet has confirmed the row. */
  kept(v: boolean) { this.set($('kept'), v); if (v) { this.text.value = ''; this.count(); $('unkept').focus({ preventScroll: true }) } }
}
