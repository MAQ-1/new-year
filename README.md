# A Little World

*Even the mess became something beautiful.*

An interactive New Year 2027 card. You draw your 2026 in one line. Pip, a tiny paper person, walks it. The same sheet of paper then crumples into a ball and opens into a small paper planet with your line running across it as a road.

Drawing and watching happen entirely in the visitor's browser: no accounts, no tracking, no permissions. **Share** passes on the address of the site; with **Include my drawing** the line travels inside the link itself.

Two things are sent, and only when the visitor asks. **Leave a little piece of you** puts a message, and a name if they give one, in the site owner's private Google Sheet; it never gets a link. **Send someone my world**, inside **Share**, stores the two names, the message and the drawing in the site owner's Google Sheet, and the form says so. The person who opens the link draws a world of their own, and the two worlds meet. Setting it up: [APPS_SCRIPT_SETUP.md](APPS_SCRIPT_SETUP.md). The API: [API.md](API.md). Without it, the rest of the site works as usual.

## Run it

```
npm install
npm run dev          # http://localhost:5173
npm run build        # the site in dist/; api/ is deployed by Vercel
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
| `src/together/` | Messages for the owner, and sent worlds: the form and letter, the second planet, the bridge and the meeting |
| `api/`, `server/`, `shared/` | The functions, the link to Google, and the rules both sides check |
| `apps-script/Code.gs` | The part that runs in Google and keeps the sheet. Not in this repository |
| `public/data/crumple.bin` | The crumple, simulated ahead of time by `scripts/bake-crumple.mjs` |

## Tests

```
npm test                                  # drawing, layout and walking logic
npm run dev -- --port 5230                # then, in another terminal:
npm run test:browser                      # all browser tests, or name groups: cards390 pass390 widths letter ...
node tests/perf.mjs 390x844 4 wave 0      # plays the film with a slower CPU and measures frames
```

Sent worlds are tested against a pretend Google that runs the real `Code.gs` with a stand-in for the spreadsheet. They, and `tests/api.test.ts`, need the owner's local `apps-script/Code.gs`:

```
node tests/google.mjs                     # prints the two variables to use
GOOGLE_SCRIPT_URL=http://127.0.0.1:5299/exec GOOGLE_SCRIPT_SECRET=test-secret-0123456789 npm run dev -- --port 5230
node tests/two.mjs                        # all, or name groups: note390 send390 visit1440 trouble links ...
node tests/perf-pair.mjs 390x844 4        # frames during the meeting
node tests/pair.mjs out 'wave+heart:1440x900:hello,5.6,7.6,last,card'    # pictures at chosen moments
```

Browser tests use installed Microsoft Edge; set `CHANNEL=chrome` for Chrome. Add `?quality=0`, `1` or `2` to the address to force a detail level.

Set `SITE_URL` when building outside Vercel, so link previews get a full image address.

Fonts: Fraunces, Caveat and DM Sans, under the SIL Open Font License (`public/fonts/LICENSE.txt`).
