// Prepares Natural Earth country shapes (public domain, via the world-atlas package) for the browser.
// Names and ids are dropped: the site draws coastlines and borders, and never labels anything.
import { readFileSync, writeFileSync } from 'node:fs'
for (const [from, to] of [['countries-110m', 'world'], ['countries-50m', 'detail']]) {
  const t = JSON.parse(readFileSync(new URL(`../node_modules/world-atlas/${from}.json`, import.meta.url), 'utf8'))
  const out = {
    type: 'Topology', transform: t.transform, arcs: t.arcs,
    objects: { countries: { type: 'GeometryCollection', geometries: t.objects.countries.geometries.map(({ type, arcs }) => ({ type, arcs })) } },
  }
  const s = JSON.stringify(out)
  writeFileSync(new URL(`../public/data/${to}.json`, import.meta.url), s)
  console.log(to, (s.length / 1024) | 0, 'KB')
}
