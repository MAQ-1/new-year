# Somewhere in the Universe

*Out of everything that exists, this little moment is yours.*

A New Year 2027 wish told as one continuous camera move, drawn entirely in living ASCII. Hold a single dot until it becomes a universe, fall through it to one planet, one city, one rooftop and one person, look back at a year, and read a short letter. Then make a wish, and it begins again.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev        # development
npm run build      # type-check and build into dist/
npm run preview    # serve the production build
npm test           # unit tests
```

Camera and location only work on `https://` or `localhost`. Everything else works anywhere.

## Put it online

It is a static site: no server, database, keys or environment variables.

**Vercel:** import the repository and press Deploy, or run `npx vercel --prod`. `vercel.json` holds the build settings, caching and security headers. The address used in link previews comes from Vercel's own `VERCEL_PROJECT_PRODUCTION_URL`; on a custom domain, set `SITE_URL` (for example `https://example.com`) before building.

**Anywhere else:** upload `dist/`. Serve it over HTTPS, or the camera and location choices will quietly take their other path.

## What it does with the camera and location

- Both are asked for only after the visitor presses the matching words, and both can be refused without missing anything.
- Camera frames go from the browser to the graphics card on the same device. Nothing is recorded or uploaded, and the camera is switched off the moment the mirror is left. A saved portrait is drawn and encoded on the device.
- Location is rounded to about 10 km on arrival, held in memory to aim the globe, and never stored or sent. The city shown is imaginary, and is never presented as the visitor's own.
- The only thing kept between visits is whether sound is on.

## How it is made

| Where | What |
|---|---|
| `src/core/Application.ts` | The director. Every shot, its length, its words, its sound and what follows it |
| `src/ascii/ASCIIEngine.ts` | Turns a rendered scene into characters by comparing shapes, not only brightness |
| `src/ascii/WordPortrait.ts` | The mirror: a face written in words, each letter on its own spring |
| `src/ascii/Sprites.ts` | Characters that fly free of the grid |
| `src/worlds/` | Singularity, Cosmos, Solar, Earth, City, Star. Each is a function of time |
| `src/systems/` | Planet positions, maps, the sculpted figure, memories, fireworks, camera, location |
| `src/shaders/` | Shared GLSL |
| `src/ui/` | The few real words and buttons, and the letter (`message.ts`) |
| `src/fallback.ts` | The same story on a 2D canvas, for browsers without WebGL2 |
| `scripts/maps.mjs` | Rebuilds `public/data` from Natural Earth |

Three.js is the only runtime dependency. There is no animation library: each world computes its picture from the current time, so any moment can be reached directly and nothing drifts between fast and slow devices. All sound is synthesised in the browser.

In development, `__dev.seek('city', 12)` in the console jumps to a moment, and `?quality=0` to `3` fixes the quality level. Neither exists in production.

## Credits

IBM Plex Mono, SIL Open Font License (`public/fonts/LICENSE.txt`). Coastlines and borders from Natural Earth, public domain. Planetary elements from JPL Solar System Dynamics.
