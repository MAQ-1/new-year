import * as THREE from 'three'

/** Every printable ASCII character. The index of a glyph is its char code minus 32. */
export const FIRST = 32
export const COUNT = 95
const COLS = 16
const ROWS = 6
export const FONT = '"IBM Plex Mono", "Cascadia Mono", Menlo, Consolas, monospace'

/** Plex Mono advances exactly 0.6 em. */
const ADVANCE = 0.6
/** Width / height of a character cell. Lines sit closer than in text, so rows knit together into a picture. */
export const CELL_ASPECT = 0.68
const BASELINE = 0.82

const SOFT = '.,\'`:;-_~"'
const LINE = '+=~*^/\\|()<>-_!:;"[]{}?'
const DENSE = '#%&@$8WMB0123456789ABCDEFGHJKNPQRSTUXYZ'

const sheet = (cw: number, ch: number, weight: number, size: number, baseline: number) => {
  const c = document.createElement('canvas')
  c.width = cw * COLS
  c.height = ch * ROWS
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#fff'
  g.font = `${weight} ${size}px ${FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  for (let i = 0; i < COUNT; i++) {
    const x = (i % COLS) * cw, y = Math.floor(i / COLS) * ch
    g.save()
    g.beginPath()
    g.rect(x, y, cw, ch)
    g.clip()
    g.fillText(String.fromCharCode(FIRST + i), x + cw / 2, y + ch * baseline)
    g.restore()
  }
  return c
}

const texture = (c: HTMLCanvasElement, mip: boolean) => {
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  t.colorSpace = THREE.NoColorSpace
  t.generateMipmaps = mip
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter
  t.magFilter = mip ? THREE.LinearFilter : THREE.NearestFilter
  return t
}

/** Atlas drawn at the exact device-pixel size of a grid cell, so on-screen characters stay crisp. */
export const gridAtlas = (cw: number, ch: number) => texture(sheet(cw, ch, 500, (cw / ADVANCE) * 1.03, BASELINE), false)

/** Mip-mapped square atlas for characters that fly freely through space at any size. */
export const spriteAtlas = () => texture(sheet(64, 64, 500, 58, 0.72), true)

/** Three weights stacked vertically (light, regular, bold). The portrait picks a weight by brightness. */
export const portraitAtlas = () => {
  const cw = 48, ch = Math.round(48 / CELL_ASPECT)
  const c = document.createElement('canvas')
  c.width = cw * COLS
  c.height = ch * ROWS * 3
  const g = c.getContext('2d')!
  ;[300, 500, 700].forEach((w, i) => g.drawImage(sheet(cw, ch, w, cw / ADVANCE, BASELINE), 0, i * ch * ROWS))
  return texture(c, true)
}

/**
 * The shape of every glyph: how much ink falls in each of six regions (2 x 3).
 * Texel row 0 holds regions 0-3, row 1 holds regions 4-5, total ink and family bits.
 * The ASCII pass searches this table for the character that best fits what is underneath it.
 */
export const glyphShapes = () => {
  const cw = 30, ch = 44
  const px = sheet(cw, ch, 500, (cw / ADVANCE) * 1.03, BASELINE).getContext('2d')!.getImageData(0, 0, cw * COLS, ch * ROWS).data
  const v = new Float32Array(COUNT * 6)
  const peak = new Float32Array(6)
  for (let i = 0; i < COUNT; i++) {
    const gx = (i % COLS) * cw, gy = Math.floor(i / COLS) * ch
    for (let r = 0; r < 6; r++) {
      // Regions overlap a little, so a stroke on a boundary counts for both sides.
      const x0 = Math.max(0, (r % 2) * 15 - 2), x1 = Math.min(cw, x0 + 19)
      const y0 = Math.max(0, Math.floor(r / 2) * 14.7 - 2) | 0, y1 = Math.min(ch, y0 + 19)
      let s = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += px[((gy + y) * cw * COLS + gx + x) * 4]
      s /= 255 * (x1 - x0) * (y1 - y0)
      v[i * 6 + r] = s
      peak[r] = Math.max(peak[r], s)
    }
  }
  const out = new Uint8Array(COUNT * 2 * 4)
  for (let i = 0; i < COUNT; i++) {
    const c = String.fromCharCode(FIRST + i)
    let ink = 0
    for (let r = 0; r < 6; r++) {
      const n = v[i * 6 + r] / peak[r]
      ink += n / 6
      const o = r < 4 ? i * 4 + r : (COUNT + i) * 4 + r - 4
      out[o] = Math.round(n * 255)
    }
    out[(COUNT + i) * 4 + 2] = Math.round(ink * 255)
    out[(COUNT + i) * 4 + 3] = (SOFT.includes(c) ? 1 : 0) | (LINE.includes(c) ? 2 : 0) | (DENSE.includes(c) ? 4 : 0)
  }
  const t = new THREE.DataTexture(out, COUNT, 2, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.needsUpdate = true
  return t
}
