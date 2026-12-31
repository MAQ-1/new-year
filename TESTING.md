# Testing

Last full run: 31 December 2026, Windows 11, Chrome, integrated AMD graphics. 8 of 8 unit tests and 53 of 53 browser checks passed.

## Run the tests

```
npm test                                   # unit tests, under a second
npx vite --port 5210 --strictPort          # in a second terminal
npm run build
npx vite preview --port 5211 --strictPort  # in a third
npm run test:browser                       # everything, one after another
node tests/browser.mjs letter sizes        # or only some scenarios
node tests/browser.mjs speed               # frame costs; run it alone
```

The scenarios are independent. Two at a time is safe on an integrated graphics card; more will time out. They need Chrome installed.

## Checked automatically

- The letter is word for word. Planet positions agree with the 2026 equinox and solstices and the 2020 Jupiter-Saturn conjunction. Locations are rounded on arrival.
- The production build plays from the first touch to the letter, with camera and location allowed: 114 s, no errors, no request to any other host.
- Early release, holding the space bar, a held star, its release, and the return to the first dot.
- Location and camera refused; a photograph instead; saving the portrait; the camera off as soon as the mirror is left; nothing stored.
- Text and buttons at 320, 360, 375, 390, 412, 430, 768, 1024, 1440 and 1920 wide, and a phone on its side: on screen, not overlapping, at least 44 px tall.
- Six loops without growth in memory. A hidden tab. A lost and restored graphics context. Reduced motion. Lowest quality. No WebGL at all.
- Development jumps are absent from production. The security headers in `vercel.json` do not block anything (checked by hand with a local script).

## Looked at, frame by frame

Singularity, Big Bang, galaxy, Sun, Saturn, Jupiter, Mars, Earth, the fall to a city, the rooftop, "You.", all six months, the memories, the mirror gathering, the word portrait, touch, zoom and the saved picture, the gold ascent, the Moon, Earth's year, 2026 becoming 2027, the letter, the wish, the launch, and the return to the dot. Desktop at 1440x900; about half of them also at 390x844.

## Not verified: needs a person or a real device

- **How it sounds.** The sound code runs without errors, but nobody has listened to it.
- **A real face in the mirror.** Tests used Chrome's artificial camera picture and the rooftop character.
- **Any physical phone**: speed, heat, iPhone Safari, notches, the native share sheet, two-finger zoom.
- Safari and Firefox on any device.
- Slow or interrupted networks, and screen readers.
- The site once deployed.

`node tests/shot.mjs name 1440x900 city@12 year@7` saves pictures of any moment to `shots/`; `tests/sheet.mjs` tiles them.
