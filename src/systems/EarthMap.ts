import * as THREE from 'three'
import { DEG } from '../utils/math.ts'

type Topology = {
  arcs: [number, number][][]
  transform: { scale: [number, number]; translate: [number, number] }
  objects: Record<string, { geometries: { type: string; arcs: number[][] | number[][][] }[] }>
}
type Ring = Float32Array

/** Real cities, roughly weighted by population, so the night side glows where people actually live. */
const CITIES: [lat: number, lon: number, weight: number][] = [
  [35.7, 139.7, 9], [28.6, 77.2, 9], [31.2, 121.5, 8], [23.8, 90.4, 7], [-23.5, -46.6, 7], [19.4, -99.1, 7], [30, 31.2, 7], [39.9, 116.4, 7], [19.1, 72.9, 8], [34.7, 135.5, 6],
  [40.7, -74, 8], [24.9, 67, 6], [22.6, 88.4, 6], [-34.6, -58.4, 5], [41, 29, 6], [14.6, 121, 6], [6.5, 3.4, 6], [-22.9, -43.2, 5], [23.1, 113.3, 6], [34, -118.2, 7],
  [55.8, 37.6, 6], [48.9, 2.4, 6], [51.5, -0.1, 6], [-6.2, 106.8, 7], [13.1, 80.3, 5], [12.97, 77.6, 6], [17.4, 78.5, 5], [31.5, 74.3, 5], [13.8, 100.5, 5], [37.6, 127, 6],
  [35.7, 51.4, 5], [-12, -77, 4], [4.7, -74.1, 4], [10.8, 106.7, 5], [22.3, 114.2, 5], [23, 72.6, 4], [18.5, 73.9, 4], [26.9, 75.8, 3], [26.8, 80.9, 3], [21.1, 79.1, 3],
  [33.3, 44.4, 4], [24.7, 46.7, 4], [25.2, 55.3, 5], [-26.2, 28, 5], [-33.9, 18.4, 3], [-1.3, 36.8, 4], [9, 38.7, 3], [-4.3, 15.3, 4], [5.6, -0.2, 3], [33.6, -7.6, 3],
  [40.4, -3.7, 5], [41.4, 2.2, 4], [41.9, 12.5, 4], [45.5, 9.2, 5], [52.5, 13.4, 4], [50.1, 8.7, 4], [48.1, 11.6, 3], [52.2, 21, 3], [50.4, 30.5, 3], [59.9, 30.3, 3],
  [59.3, 18.1, 3], [55.7, 12.6, 3], [60.2, 25, 2], [59.9, 10.7, 2], [52.4, 4.9, 4], [50.9, 4.4, 4], [48.2, 16.4, 3], [47.5, 19, 3], [44.4, 26.1, 3], [38, 23.7, 3],
  [38.7, -9.1, 3], [53.3, -6.3, 2], [53.5, -2.2, 4], [41.9, -87.6, 6], [29.8, -95.4, 5], [32.8, -96.8, 5], [33.7, -84.4, 4], [25.8, -80.2, 5], [38.9, -77, 5], [42.4, -71.1, 4],
  [37.8, -122.4, 5], [47.6, -122.3, 3], [39.7, -105, 3], [33.4, -112, 3], [44.98, -93.3, 3], [42.3, -83, 3], [43.7, -79.4, 4], [45.5, -73.6, 3], [49.3, -123.1, 2], [51, -114, 2],
  [20.7, -103.3, 3], [25.7, -100.3, 3], [23.1, -82.4, 2], [10.5, -66.9, 3], [-33.4, -70.7, 4], [-0.2, -78.5, 2], [-15.8, -47.9, 3], [-12.97, -38.5, 3], [-30, -51.2, 3], [-19.9, -43.9, 3],
  [-33.9, 151.2, 4], [-37.8, 145, 4], [-27.5, 153, 3], [-31.95, 115.9, 2], [-36.8, 174.8, 2], [1.35, 103.8, 5], [3.1, 101.7, 4], [21, 105.8, 4], [16.8, 96.2, 3], [25, 121.5, 4],
  [30.6, 104.1, 5], [30.6, 114.3, 5], [29.6, 106.5, 5], [22.5, 114.1, 5], [39.1, 117.2, 4], [34.3, 108.9, 4], [41.8, 123.4, 3], [45.8, 126.6, 3], [43.1, 131.9, 2], [55, 82.9, 2],
  [56.8, 60.6, 2], [41.3, 69.2, 3], [43.2, 76.9, 2], [34.5, 69.2, 2], [33.7, 73.1, 3], [27.7, 85.3, 2], [6.9, 79.9, 3], [8.5, 76.9, 2], [9.97, 76.3, 3], [11, 77, 2],
  [17.7, 83.3, 2], [20.3, 85.8, 2], [25.6, 85.1, 3], [26.1, 91.7, 2], [30.9, 75.9, 2], [30.3, 78, 2], [22.7, 75.9, 2], [21.2, 72.8, 3], [36.8, 10.2, 2], [36.8, 3.1, 3],
  [32.1, 34.8, 3], [33.9, 35.5, 2], [39.9, 32.9, 3], [38.4, 27.1, 2], [15.6, 32.5, 2], [12, 8.5, 2], [14.7, -17.4, 2], [-8.8, 13.2, 2], [-6.8, 39.3, 2], [-29.9, 31, 2], [43.1, 141.4, 2], [33.6, 130.4, 3], [35.2, 136.9, 4], [35.2, 129, 3],
]

const decode = (t: Topology, object: string): Ring[] => {
  const { scale, translate } = t.transform
  const arcs = t.arcs.map((arc) => {
    let x = 0, y = 0
    return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]])
  })
  const rings: Ring[] = []
  const add = (ids: number[]) => {
    const pts: number[] = []
    for (const id of ids) {
      const a = id < 0 ? [...arcs[~id]].reverse() : arcs[id]
      for (let i = pts.length ? 1 : 0; i < a.length; i++) pts.push(a[i][0], a[i][1])
    }
    rings.push(new Float32Array(pts))
  }
  for (const g of t.objects[object].geometries) {
    if (g.type === 'Polygon') (g.arcs as number[][]).forEach(add)
    else if (g.type === 'MultiPolygon') (g.arcs as number[][][]).forEach((p) => p.forEach(add))
  }
  return rings
}

/** Draws land, borders and city light into the three channels of one canvas covering a window of the world. */
const paint = (rings: Ring[], w: number, h: number, west: number, north: number, perDegX: number, perDegY: number, border: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'lighter'
  const p = new Path2D()
  const east = west + w / perDegX, south = north - h / perDegY
  for (const r of rings) {
    let x0 = 999, x1 = -999, y0 = 999, y1 = -999
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1])
    }
    if (x1 < west || x0 > east || y1 < south || y0 > north) continue
    for (let i = 0; i < r.length; i += 2) {
      const x = (r[i] - west) * perDegX, y = (north - r[i + 1]) * perDegY
      if (i) p.lineTo(x, y)
      else p.moveTo(x, y)
    }
    p.closePath()
  }
  g.fillStyle = '#f00'
  g.fill(p, 'evenodd')
  // A soft edge, so the coastline stays smooth when the camera is close.
  g.strokeStyle = '#0f0'
  g.lineWidth = border
  g.stroke(p)
  for (const [lat, lon, k] of CITIES) {
    const x = (lon - west) * perDegX, y = (north - lat) * perDegY
    const s = (0.5 + k * 0.17) * Math.min(perDegY, 40)
    if (x < -s || y < -s || x > w + s || y > h + s) continue
    const sx = s / Math.max(0.3, Math.cos(lat * DEG))
    g.save()
    g.translate(x, y)
    g.scale(sx / s, 1)
    const f = g.createRadialGradient(0, 0, 0, 0, 0, s)
    const a = Math.min(1, 0.45 + k * 0.08)
    f.addColorStop(0, `rgba(0,0,255,${a})`)
    f.addColorStop(0.25, `rgba(0,0,255,${a * 0.42})`)
    f.addColorStop(1, 'rgba(0,0,255,0)')
    g.fillStyle = f
    g.fillRect(-s, -s, 2 * s, 2 * s)
    g.restore()
  }
  return c
}

const tex = (c: HTMLCanvasElement, wrap: boolean) => {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.generateMipmaps = false
  t.minFilter = t.magFilter = THREE.LinearFilter
  return t
}

let detailed: Promise<Ring[]> | null = null

/** The whole planet. */
export const worldMap = async (size: number) => {
  const res = await fetch('/data/world.json')
  if (!res.ok) throw new Error(`world map: ${res.status}`)
  const t = (await res.json()) as Topology
  const k = size / 360
  return tex(paint(decode(t, 'countries'), size, size / 2, -180, 90, k, k, size / 1600), true)
}
/** Finer coastlines, fetched while the visitor is still watching stars. */
export const preloadDetail = () => (detailed ??= fetch('/data/detail.json').then((r) => {
  if (!r.ok) throw new Error(`detail map: ${r.status}`)
  return r.json()
}).then((t) => decode(t as Topology, 'countries')))

/** A close map around one place. half is the half-width in degrees of latitude. */
export const regionMap = async (lat: number, lon: number, half: number) => {
  const rings = await preloadDetail()
  const size = 1024
  const stretch = Math.max(0.2, Math.cos(lat * DEG))
  const ky = size / (2 * half)
  return { texture: tex(paint(rings, size, size, lon - half / stretch, lat + half, ky * stretch, ky, 2.4), false), half, stretch }
}
