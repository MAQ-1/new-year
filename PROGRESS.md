# Progress

Branch `paper-world`. The previous site is untouched on `main`.

## Done

- Desk, paper, graphite, pencil demo, tap instead of drawing, start over, automatic start
- Pip: walk, reactions, fold, riding the ball, planting the flag, waving, sitting, letter throw
- One sheet from page to ball to planet, with no swap or crossfade
- Worlds grown from the drawing: roads, lakes in loops, mountains at sharp turns, rivers, villages
- Celebration, greeting, free play, letter, postcards (1080x1920, 1080x1080, 2560x1440), share links
- Sound and music, reduced motion path, readable fallback without 3D

## Measured, on one Windows laptop (RTX 3050, Edge)

| Check | Result |
| --- | --- |
| 1440x900, full film, production build | 84 to 132 fps on a 144 Hz screen; slowest frame 28 ms |
| 390x844, CPU slowed 4x, medium quality | 96 to 139 fps; slowest frame 118 ms (measured before the last caption fix) |
| 390x844, CPU slowed 5x, densest scribble, low quality | 64 to 92 fps during the film; slowest frame 65 ms |
| Desk visible, local server, cold shader cache | 1.2 to 1.8 s |
| Six replays without reload | geometry, texture and program counts stay level |
| Download | about 275 KB script, 650 KB paper data, 180 KB fonts and textures |

CPU slowdown does not slow the graphics chip, so these are not phone results.

## Not tested

- Any real phone or tablet, Safari, Firefox
- The phone's own share sheet (the code path exists; tests cover the download)
- Sound by ear: only levels and silence before the first tap were measured
- A deployed copy. Nothing has been pushed or deployed

## Two little worlds (branch `two-little-worlds`)

Built: sending, the sealed envelope, links, the welcome, the meeting, the letter, the joint postcard, the API and `Code.gs`. "Invite someone" is gone.

| Meeting, production build, same laptop | Result |
| --- | --- |
| 1440x900, two runs | 50 to 106 fps; slowest frame 35 ms |
| 390x844, CPU slowed 4x | 35 to 53 fps; slowest frame 139 ms |

Not tested: a real Google Sheet or Apps Script deployment, a Vercel deployment, real phones, Safari, Firefox, WhatsApp itself.
