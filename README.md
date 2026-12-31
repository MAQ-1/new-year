# A Little World

*Even the mess became something beautiful.*

An interactive New Year 2027 card. You draw your 2026 in one line. Pip, a tiny paper person, walks it. The same sheet of paper then crumples into a ball and opens into a small paper planet with your line running across it as a road.

Everything happens in the visitor's browser: no accounts, no server, no tracking, no permissions. A drawing leaves the page only if the visitor shares a link, and then it travels inside the link itself.

## Run it

```
npm install
npm run dev          # http://localhost:5173
npm run build        # static site in dist/
npm run preview      # serves dist/ with the same security headers as vercel.json
```

## Where things are

| Path | What it does |
| --- | --- |
| `src/main.ts` | Input, the visitor's states, free play, warming up shaders |
| `src/film.ts` | The film: one clock drives camera, light, folding, growth and Pip |
| `src/draw/path.ts` | Reads a drawing: loops, corners, hearts, scribbles; packs it into a link |
| `src/paper/` | The one sheet of paper, graphite and lettering |
| `src/pip/` | Pip's body, poses and walk along the line |
| `src/world/layout.ts` | Turns a drawing into a world; the same line always gives the same world |
| `src/world/planet.ts`, `kit.ts` | Builds that world out of paper |
| `src/core/audio.ts` | All sound and music, synthesised live |
| `src/ui/` | Words, letter, save and share |
| `public/data/crumple.bin` | The crumple, simulated ahead of time by `scripts/bake-crumple.mjs` |

## Tests

```
npm test                                  # drawing, layout and walking logic
npm run dev -- --port 5230                # then, in another terminal:
npm run test:browser                      # all browser tests, or name groups: drawings1 widths letter ...
node tests/perf.mjs 390x844 4 wave 0      # plays the film with a slower CPU and measures frames
```

Browser tests use installed Microsoft Edge; set `CHANNEL=chrome` for Chrome. Add `?quality=0`, `1` or `2` to the address to force a detail level.

Set `SITE_URL` when building outside Vercel, so link previews get a full image address.

Fonts: Fraunces, Caveat and DM Sans, under the SIL Open Font License (`public/fonts/LICENSE.txt`).
