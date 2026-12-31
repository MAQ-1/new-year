// Real-browser checks. Each scenario stands alone: node tests/browser.mjs [scenario ...]
// "journey" plays the production build in real time (about two and a half minutes); the rest use the dev server's jumps.
//   npx vite --port 5210 --strictPort      and      npx vite preview --port 5211 --strictPort
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('shots', { recursive: true })
const DEV = process.env.DEV_URL ?? 'http://localhost:5210/', PROD = process.env.PROD_URL ?? 'http://localhost:5211/'
const gpu = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const fake = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`) }

const open = async ({ url = DEV, args = [...gpu, ...fake], context = {}, init, ready = true } = {}) => {
  const browser = await chromium.launch({ channel: 'chrome', args })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context })
  const page = await ctx.newPage()
  const errors = [], hosts = new Set()
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host) })
  if (init) await page.addInitScript(init)
  await page.goto(url)
  if (ready) await page.waitForFunction(() => window.__dev?.ready, null, { timeout: 40000 })
  return { browser, ctx, page, errors, hosts }
}
const at = (page) => page.evaluate(() => window.__dev.at()[0])
const until = (page, shot, timeout = 20000) => page.waitForFunction((s) => window.__dev.at()[0] === s, shot, { timeout }).then(() => true, () => false)
const button = (page, text) => page.getByRole('button', { name: text })

const S = {
  async opening() {
    const { browser, page, errors } = await open()
    const charge = () => page.evaluate(() => window.__dev.app.sing.charge)
    await page.mouse.move(400, 300); await page.mouse.down(); await page.waitForTimeout(1100)
    const c1 = await charge(); await page.mouse.up(); await page.waitForTimeout(3200)
    check('letting go early disperses', c1 > 0.2 && (await charge()) < 0.02, c1.toFixed(2))
    check('the dot comes back', await page.evaluate(() => document.getElementById('dot').classList.contains('on')))
    await page.keyboard.down('Space'); const byKey = await until(page, 'bang', 8000); await page.keyboard.up('Space')
    check('holding space begins the universe', byKey)
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async tap() {
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      const { browser, page, errors } = await open({ context: { viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 700 } })
      await page.evaluate(() => window.__dev.app.go('open')); await page.waitForTimeout(1500)
      const skip = button(page, 'skip to the wish')
      check(`${w}: skip waits at first`, !(await skip.isVisible()))
      await page.waitForTimeout(3300)
      const o = await page.evaluate(() => { const b = [...document.querySelectorAll('#corner button')].find((b) => /skip/.test(b.textContent)), r = b.getBoundingClientRect(); return [+getComputedStyle(b).opacity, r.width, r.height, r.left] })
      check(`${w}: then it can be seen and tapped`, o[0] > 0.9 && o[1] >= 44 && o[2] >= 44 && o[3] >= 0, o.map((v) => +v.toFixed(2)).join())
      await page.screenshot({ path: `shots/t-open-${w}.png` })
      await page.touchscreen.tap(w / 2, h * 0.6)
      check(`${w}: a tap begins the universe`, await until(page, 'bang', 8000))
      check(`${w}: no errors`, !errors.length, errors[0] ?? ''); await browser.close()
    }
  },
  /** Skipping before the planet exists: the letter must not wait for it. */
  async early() {
    const { browser, page, errors } = await open({ ready: false, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, init: () => {
      const f = window.fetch; window.fetch = (u, ...a) => /world/.test(String(u)) ? new Promise((r) => setTimeout(r, 9000)).then(() => f(u, ...a)) : f(u, ...a)
    } })
    const skip = button(page, 'skip to the wish'); await skip.waitFor({ timeout: 20000 }); const t0 = Date.now(); await skip.tap()
    await page.waitForSelector('#letter.on', { timeout: 20000 })
    check('skipping early opens the letter at once', Date.now() - t0 < 3000, `${Date.now() - t0} ms`)
    check('before the planet has loaded', !(await page.evaluate(() => !!window.__dev)))
    await page.waitForFunction(() => window.__dev?.ready, null, { timeout: 40000 }); await page.waitForTimeout(3200); await page.screenshot({ path: 'shots/t-early.png' })
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async denied() {
    const { browser, page, errors } = await open({ args: gpu, init: () => {
      navigator.geolocation.getCurrentPosition = (_ok, no) => setTimeout(() => no({ code: 1 }), 200)
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
    } })
    await page.evaluate(() => window.__dev.seek('earth', 0, false)); await button(page, 'Find me').click()
    check('location refused: the journey goes on', await until(page, 'fall', 4000))
    await page.evaluate(() => window.__dev.seek('stand', 5, false)); await button(page, 'Show me').click()
    check('camera refused: the person reflects instead', (await until(page, 'mirror', 4000)) && await page.evaluate(() => window.__dev.app.useStill))
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async allowed() {
    const { browser, page, errors, hosts } = await open({ context: { permissions: ['geolocation', 'camera'], geolocation: { latitude: -33.8688, longitude: 151.2093 }, acceptDownloads: true } })
    await page.evaluate(() => window.__dev.seek('earth', 0, false)); await button(page, 'Find me').click()
    check('location allowed', await until(page, 'fall', 5000))
    const p = await page.evaluate(() => window.__dev.app.place)
    check('only a blurred place is kept', p.lat === -33.9 && p.lon === 151.2, JSON.stringify(p))
    await page.waitForTimeout(4200); await page.screenshot({ path: 'shots/t-sydney.png' })
    await page.evaluate(() => window.__dev.seek('stand', 5, false)); await button(page, 'Show me').click()
    check('camera allowed', (await until(page, 'mirror', 6000)) && await page.evaluate(() => window.__dev.app.lens.live))
    await page.waitForTimeout(5000); await page.screenshot({ path: 'shots/t-camera.png' })
    await page.mouse.move(560, 360); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 12 })
    await page.screenshot({ path: 'shots/t-liquid.png' }); await page.mouse.up()
    await page.mouse.move(640, 360); await page.mouse.wheel(0, -900); await page.waitForTimeout(900)
    const z = await page.evaluate(() => window.__dev.app.portrait.zoom); await page.screenshot({ path: 'shots/t-zoom.png' })
    check('zooming into the words', z > 2, z.toFixed(1)); await page.mouse.wheel(0, 3000)
    const save = page.waitForEvent('download', { timeout: 12000 })
    await button(page, 'Save this portrait').click(); const d = await save.catch(() => null)
    if (d) await d.saveAs('shots/t-portrait.png')
    check('the portrait can be kept', !!d, d?.suggestedFilename())
    await button(page, "when you're ready").click(); await until(page, 'lift')
    check('the camera is off as soon as the mirror is left', !(await page.evaluate(() => window.__dev.app.lens.live)))
    await page.evaluate(() => window.__dev.seek('stand', 5, false)); await page.waitForTimeout(300)
    await page.setInputFiles('#file', 'shots/t-sydney.png')
    check('a photograph works too', await until(page, 'mirror', 5000))
    check('nothing left this machine', [...hosts].every((h) => h.startsWith('localhost')), [...hosts].join())
    check('nothing about the visitor is stored', (await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'sound').length + document.cookie.length)) === 0)
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async sizes() {
    const { browser, page, errors } = await open()
    for (const [w, h] of [[320, 568], [360, 740], [375, 667], [390, 844], [412, 915], [430, 932], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h })
      const bad = []
      for (const [shot, t] of [['earth', 3], ['stand', 6]]) {
        await page.evaluate(([s, t]) => window.__dev.seek(s, t), [shot, t]); await page.waitForTimeout(1500)
        bad.push(...await page.evaluate((shot) => {
          const out = [], l = document.querySelector('#line p.on').getBoundingClientRect()
          for (const b of document.querySelectorAll('#ask button')) {
            const r = b.getBoundingClientRect()
            if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${shot}: "${b.textContent}" off screen`)
            if (r.top < l.bottom - 1 && r.left < l.right && r.right > l.left) out.push(`${shot}: "${b.textContent}" under the text by ${Math.round(l.bottom - r.top)}`)
            if (r.height < 44) out.push(`${shot}: small target`)
          }
          if (l.top < 60) out.push(`${shot}: text too high`)
          return out
        }, shot))
      }
      check(`${w}x${h}`, !bad.length, bad.join('; '))
    }
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  /** Nothing drawn on the canvas may touch the words, at any scroll position. */
  async clear() {
    const { browser, page, errors } = await open()
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.evaluate(() => { window.__dev.seek('open', 0, false); window.__dev.seek('wish', 0, false) }); await page.waitForTimeout(1200)
      const r = await page.evaluate(async () => {
        const d = window.__dev.app, l = document.getElementById('letter'), g = d.renderer.getContext(), c = d.renderer.domElement, k = c.width / innerWidth
        const box = l.firstElementChild.getBoundingClientRect(), W = Math.floor(box.width * k), bottom = Math.ceil(innerHeight * 0.18 * k), H = c.height - bottom, px = new Uint8Array(W * H * 4)
        let worst = 0
        for (let i = 0; i < 40; i++) { d.step(0.25); g.readPixels(Math.floor(box.left * k), bottom, W, H, g.RGBA, g.UNSIGNED_BYTE, px); for (let j = 0; j < px.length; j += 4) worst = Math.max(worst, px[j], px[j + 1], px[j + 2]) }
        const more = document.getElementById('more').getBoundingClientRect()
        const all = new Uint8Array(c.width * c.height * 4); g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, all)
        return { worst, earth: all.reduce((m, v, i) => i % 4 < 3 ? Math.max(m, v) : m, 0), more: [more.top / innerHeight, more.bottom / innerHeight], shown: document.getElementById('more').classList.contains('on') }
      })
      check(`${w}x${h}: nothing behind the letter`, r.worst < 8 && r.earth > 60, `brightest pixel ${r.worst}; the Earth below it ${r.earth}`)
      check(`${w}x${h}: the scroll hint shows, below the words`, r.shown && r.more[0] > 0.82 && r.more[1] < 0.93, r.more.map((v) => v.toFixed(3)).join())
    }
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async letter() {
    const { browser, page, errors } = await open({ context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] } })
    await page.evaluate(() => { navigator.share = undefined; window.__dev.seek('open', 0, false) })
    await button(page, 'skip to the wish').tap()
    check('skip leads to the wish', await until(page, 'wish', 4000))
    check('the opening is gone', await page.evaluate(() => !document.querySelector('#dot.on, #begin.on')))
    await page.waitForTimeout(3500); await page.screenshot({ path: 'shots/t-letter-1.png' })
    await page.evaluate(() => { const l = document.getElementById('letter'); l.scrollTop = l.scrollHeight }); await page.waitForTimeout(9000)
    check('the scroll hint goes once it is understood', await page.evaluate(() => !document.getElementById('more').classList.contains('on')))
    await page.screenshot({ path: 'shots/t-letter-2.png' })
    check('every paragraph has appeared', await page.evaluate(() => [...document.querySelectorAll('#letter p, #letter h2')].every((p) => p.classList.contains('on'))))
    await button(page, 'Share').tap(); await page.waitForTimeout(300)
    const link = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => e.message)
    check('sharing copies the plain address', link === DEV, link)
    await button(page, 'One last thing').tap()
    check('the last star answers', await until(page, 'star', 3000)); await page.waitForTimeout(4200)
    check('it says what to do', await page.evaluate(() => { const h = document.getElementById('hold'); return h.textContent === 'Hold the star' && getComputedStyle(h).opacity > 0.9 }))
    await page.screenshot({ path: 'shots/t-star.png' })
    const was = await page.evaluate(() => window.__dev.app.letter.place)
    await button(page, 'back to the letter').tap(); await until(page, 'wish', 2000); await page.waitForTimeout(2200); await page.screenshot({ path: 'shots/t-back.png' })
    const back = await page.evaluate(() => [document.getElementById('letter').scrollTop, document.querySelectorAll('#letter p.on, #letter h2.on').length, window.__dev.app.star.show])
    check('there is a way back, to the same place', back[0] > 100 && Math.abs(back[0] - was) < 2 && back[1] === 13 && back[2] === 0, back.join())
    await button(page, 'One last thing').tap(); await until(page, 'star', 3000); await page.waitForTimeout(4200)
    await page.touchscreen.tap(195, 370); check('a tapped star gathers and leaves by itself', await until(page, 'launch', 5000))
    await page.evaluate(() => window.__dev.seek('star', 3, false)); await page.waitForTimeout(500)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 370 }] }); await page.waitForTimeout(2600)
    await page.screenshot({ path: 'shots/t-star-held.png' })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    check('a held star is launched when released', await until(page, 'launch', 1500))
    for (const s of [2, 5, 8.5, 12]) { await page.waitForFunction((s) => window.__dev.at()[1] >= s, s, { timeout: 15000 }); await page.screenshot({ path: `shots/t-launch-${s}.png` }) }
    check('and everything returns to the first dot', await until(page, 'open', 9000))
    await page.waitForTimeout(1500); await page.screenshot({ path: 'shots/t-again.png' })
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  // Uncapped frame rates for each quality level. Run it alone: anything else on the graphics card spoils the numbers.
  async speed() {
    const { browser, page } = await open({ args: [...gpu, '--disable-gpu-vsync', '--disable-frame-rate-limit'], context: { viewport: { width: 1920, height: 1080 } } })
    const run = (tier) => page.evaluate(async (tier) => {
      const d = window.__dev, a = d.app, g = a.renderer.getContext(), px = new Uint8Array(4), out = {}
      a.quality.locked = true; a.quality.tier = tier; a.quality.particles = [0.28, 0.45, 0.7, 1][tier]; a.resize()
      cancelAnimationFrame(a.raf)
      for (const [s, t] of [['bang', 1.2], ['bang', 7], ['solar', 7], ['earth', 2], ['fall', 7], ['city', 3], ['city', 17], ['year', 7], ['year', 13], ['mirror', 5], ['turn', 11], ['wish', 1]]) {
        d.seek(s, t); for (let i = 0; i < 5; i++) a.step(1 / 60)
        g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px)
        const t0 = performance.now(); let n = 0
        while (performance.now() - t0 < 420) { a.step(1 / 60); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); n++ }
        out[`${s}@${t}`] = +((performance.now() - t0) / n).toFixed(1)
      }
      return out
    }, tier)
    for (const [w, h] of [[1920, 1080], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h })
      for (const t of [3, 2, 1, 0]) console.log(`    ${w}x${h} level ${t}, ms per frame:`, JSON.stringify(await run(t)))
    }
    await browser.close()
  },
  async loops() {
    const { browser, page, errors } = await open({ args: [...gpu, ...fake, '--js-flags=--expose-gc'] })
    const round = () => page.evaluate(async () => {
      const d = window.__dev, wait = (ms) => new Promise((r) => setTimeout(r, ms))
      for (const [s, t] of [['open', 0], ['bang', 3], ['solar', 8], ['earth', 1], ['fall', 5], ['city', 12], ['year', 8], ['stand', 5], ['mirror', 3], ['lift', 3], ['rise', 3], ['orbit', 3], ['turn', 11], ['wish', 1], ['star', 3], ['launch', 7]]) { d.seek(s, t); await wait(180) }
      await wait(1300); window.gc?.()
      const m = d.app.renderer.info
      return { geometries: m.memory.geometries, textures: m.memory.textures, programs: m.programs.length, heap: Math.round(performance.memory.usedJSHeapSize / 1e6), nodes: document.querySelectorAll('*').length }
    })
    const log = []; for (let i = 0; i < 6; i++) log.push(await round())
    const [a, b] = [log[1], log[5]]
    check('five more loops add nothing to the graphics card', a.geometries === b.geometries && a.programs === b.programs && b.textures - a.textures <= 1, JSON.stringify([a, b]))
    check('nor to the page', b.nodes <= a.nodes + 2 && b.heap < a.heap * 1.25)
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async interruptions() {
    const { browser, page, errors } = await open()
    await page.evaluate(() => window.__dev.seek('bang', 2, false)); await page.waitForTimeout(300)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
    const t0 = await page.evaluate(() => window.__dev.at()[1]); await page.waitForTimeout(900)
    const t1 = await page.evaluate(() => window.__dev.at()[1]); check('a hidden tab stops completely', t0 === t1)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }); await page.waitForTimeout(500)
    const t2 = await page.evaluate(() => window.__dev.at()[1]); check('and continues from the same moment', t2 > t1 && t2 - t1 < 1.2, (t2 - t1).toFixed(2))
    await page.evaluate(() => { const g = window.__dev.app.renderer.getContext(); window.x = g.getExtension('WEBGL_lose_context'); window.x.loseContext() }); await page.waitForTimeout(500)
    await page.evaluate(() => window.x.restoreContext()); await page.waitForTimeout(4000)
    await page.evaluate(() => window.__dev.seek('solar', 7)); await page.waitForTimeout(2500); await page.screenshot({ path: 'shots/t-restored.png' })
    const lit = await page.evaluate(() => { const a = window.__dev.app; a.step(0); const g = a.renderer.getContext(), p = new Uint8Array(4 * 200 * 200); g.readPixels(400, 300, 200, 200, g.RGBA, g.UNSIGNED_BYTE, p); return p.filter((v, i) => i % 4 < 3 && v > 40).length })
    check('a lost graphics context is rebuilt', lit > 500, lit)
    check('no errors', !errors.filter((e) => !/context/i.test(e)).length, errors[0] ?? ''); await browser.close()
  },
  async gentle() {
    const { browser, page, errors } = await open({ context: { reducedMotion: 'reduce' } })
    const seen = []
    for (const s of ['bang', 'solar', 'fall', 'city', 'rise', 'launch']) { await page.evaluate((s) => window.__dev.seek(s, 1.2, false), s); await page.waitForTimeout(700); seen.push(await at(page)) }
    check('reduced motion plays through stills', seen.length === 6 && !errors.length, errors[0] ?? seen.join())
    await browser.close()
    const low = await open({ url: `${DEV}?quality=0`, context: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 } })
    await low.page.evaluate(() => window.__dev.seek('city', 17.8)); await low.page.waitForTimeout(900); await low.page.screenshot({ path: 'shots/t-low.png' })
    check('lowest quality runs', !low.errors.length, low.errors[0] ?? ''); await low.browser.close()
  },
  async plain() {
    const { browser, page, errors } = await open({ url: PROD, ready: false, init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a) } } })
    await page.waitForSelector('#dot.on'); await page.waitForTimeout(400)
    await page.mouse.move(700, 400); await page.mouse.down(); await page.waitForTimeout(2900); await page.mouse.up()
    await page.waitForTimeout(3200); await page.screenshot({ path: 'shots/t-plain.png' })
    check('without WebGL the words still come', (await page.locator('#line').innerText()).includes('In a universe'))
    await page.waitForSelector('#letter.on', { timeout: 25000 }); check('and so does the wish', true)
    await page.evaluate(() => { const l = document.getElementById('letter'); l.scrollTop = l.scrollHeight }); await page.waitForTimeout(5000); await page.screenshot({ path: 'shots/t-plain-letter.png' })
    await button(page, 'One last thing').click(); await page.waitForTimeout(3500); await page.screenshot({ path: 'shots/t-plain-star.png' })
    await button(page, 'back to the letter').click(); check('back to the letter', await page.evaluate(() => document.getElementById('letter').classList.contains('on')))
    await page.waitForTimeout(700); await button(page, 'One last thing').click(); await page.waitForTimeout(2500); await page.mouse.click(700, 400)
    await page.waitForSelector('#dot.on', { timeout: 12000 }); check('a tapped star leads back to the dot', true)
    check('development jumps are not in production', await page.evaluate(() => !('__dev' in window)))
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
  async journey() {
    const { browser, page, errors, hosts } = await open({ url: PROD, ready: false, context: { viewport: { width: 1440, height: 900 }, permissions: ['geolocation', 'camera'], geolocation: { latitude: 29.8649, longitude: 77.8965 } }, init: () => {
      window.frames_ = []; let l = 0; const f = (n) => { if (l) window.frames_.push([n, n - l]); l = n; requestAnimationFrame(f) }; requestAnimationFrame(f)
    } })
    await page.waitForSelector('#begin.on'); const t0 = Date.now(), marks = []
    let last = ''
    const watch = setInterval(async () => { const s = await page.evaluate(() => document.querySelector('#line p.on')?.textContent ?? '').catch(() => ''); if (s && s !== last) { last = s; marks.push([((Date.now() - t0) / 1000).toFixed(1), s.replaceAll('\n', ' ')]) } }, 250)
    let n = 0; const shoot = setInterval(() => page.screenshot({ path: `shots/j-${String(n++).padStart(2, '0')}.png` }).catch(() => {}), 4000)
    await page.mouse.move(720, 450); await page.mouse.down(); await page.waitForTimeout(3600); await page.mouse.up()
    await button(page, 'Find me').click({ timeout: 45000 }); await button(page, 'Show me').click({ timeout: 75000 }); await button(page, "when you're ready").click({ timeout: 25000 })
    await page.waitForSelector('#letter.on', { timeout: 60000 }); const took = (Date.now() - t0) / 1000
    clearInterval(watch); clearInterval(shoot)
    const frames = await page.evaluate(() => window.frames_)
    for (const m of marks) console.log('   ', ...m)
    const d = frames.map((f) => f[1]).sort((a, b) => a - b), q = (p) => d[Math.floor(p * (d.length - 1))]
    writeFileSync('shots/frames.json', JSON.stringify(frames.map(([a, b]) => [Math.round(a), +b.toFixed(1)])))
    console.log(`    frames ${d.length}, mean ${(1000 * d.length / d.reduce((a, b) => a + b, 0)).toFixed(1)} fps, median ${q(0.5).toFixed(1)} ms, p95 ${q(0.95).toFixed(1)} ms, p99 ${q(0.99).toFixed(1)} ms, worst ${q(1).toFixed(0)} ms`)
    check('the whole journey, in production, start to wish', true, `${took.toFixed(0)} s`)
    check('nothing left this machine', [...hosts].every((h) => h.startsWith('localhost')), [...hosts].join())
    check('no errors', !errors.length, errors[0] ?? ''); await browser.close()
  },
}
const wanted = process.argv.slice(2), names = wanted.length ? wanted : Object.keys(S).filter((n) => n !== 'speed')
for (const n of names) {
  console.log(`\n${n}`)
  try { await S[n]() } catch (e) { check(n, false, e.message.split('\n')[0]) }
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
