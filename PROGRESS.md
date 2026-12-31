# Progress

All phases are built. The previous project was backed up, with matching checksums, before it was removed.

| Part | State |
|---|---|
| ASCII engine, free glyphs, quality levels | Done |
| Opening, Big Bang, solar system | Done |
| Earth, location, fall, city, rooftop | Done |
| The year and its memories | Done |
| Mirror, camera, photograph, saved portrait | Done; try with a real face |
| Return, orbit, 2026 to 2027 | Done |
| Letter, sharing, star, loop | Done |
| Sound | Written; needs listening |
| Fallback, reduced motion, recovery, keyboard | Done |
| Tests, documentation, Vercel configuration | Done |
| Real phones, other browsers, deployment | Not started |

## Cinematic redesign (branch `cinematic-redesign`)

| Step | State |
|---|---|
| 1. Quick fixes: tap, skip, clear letter, scroll hint, labels, wish screen, link title | Done |
| 2. Remove the discomfort | Not started |
| 3. The window | Waits for approval of 1 and 2 |

## Known limits

- The cinematic parts total about 92 seconds, just over the 75-90 asked for. Each shot's `rate` in `Application.ts` changes its speed.
- Two frames of about 146 ms: when the mirror first opens and when the letter appears.
- The heart in the greeting is an emoji, so each device draws its own.
