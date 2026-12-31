# Performance

Measured on 31 December 2026 on one laptop: integrated AMD Radeon graphics, Windows 11, Chrome, 144 Hz display. **No phone has been measured.** The phone targets below are design targets, not results.

## Whole journey, production build, 1440x900, highest quality

16,110 frames over 114 s: mean 140.7 fps (the display's limit is 144), median 6.9 ms, 95th percentile 7.0 ms, 99th 7.2 ms. Sixteen or so frames took longer than 25 ms. The worst, 646 ms, is during start-up, before the dot is likely to be touched, and the dot itself keeps breathing because the browser animates it separately. After that: four at 28-84 ms as the Big Bang hands over while the city is still being built, 146 ms when the mirror first opens, and 146 ms when the letter appears.

## Cost of one frame, uncapped, in milliseconds

`node tests/browser.mjs speed`. Each frame is forced to finish by reading one pixel back, so these include the graphics card's work. At 60 fps there are 16.7 ms to spend.

| Moment | 1920x1080 level 3 | level 2 | level 1 | level 0 | 390x844 level 2 | level 0 |
|---|---|---|---|---|---|---|
| Big Bang | 6.0 | 9.0 | 3.1 | 2.0 | 1.8 | 2.2 |
| Falling to the city | 6.8 | 3.1 | 4.2 | 3.3 | 1.4 | 1.5 |
| "You." | 6.0 | 4.1 | 2.9 | 3.3 | 1.7 | 2.3 |
| The year | 5.8 | 4.7 | 4.1 | 3.3 | 2.5 | 2.5 |
| Mirror | 8.0 | 4.7 | 3.4 | 3.2 | 4.6 | 3.6 |
| 2027 | 3.4 | 3.4 | 2.4 | 2.5 | 1.6 | 2.3 |
| The letter | 1.7 | 1.5 | 1.2 | 1.7 | 1.2 | 0.7 |

Single short samples: differences of a millisecond or two between levels are noise.

## Loading

The dot is plain text and appears at once. Everything else is built behind it, in order of need, with shaders compiled in the background. On this laptop, development server, cold shader cache:

| Ready | After |
|---|---|
| Big Bang | 1.9 s |
| Solar system | 3.6 s |
| Earth | 6.9 s |
| City | 7.5 s |

The Big Bang is needed about 3 s after the first touch and the city about 30 s after it. If something is late, the current shot waits on its last frame rather than cutting to black.

Splitting the planet shader into one program per planet took the solar system from 4.6 s to 1.6 s of compilation. Earth is still the slowest at 3.2 s.

Size over the network: about 200 KB of compressed script, 96 KB of world map, four font files, and 715 KB of finer coastlines fetched later and optional.

## Quality levels

| Level | Character size | Pixel density cap | Samples per character | Particles |
|---|---|---|---|---|
| 3 | 1x | 2 | 4x6 | 100% |
| 2 | 1x | 2 | 2x3 | 70% |
| 1 | 1.15x | 1.5 | 2x3 | 45% |
| 0 | 1.35x | 1 | 2x3 | 28% |

The first level is a guess from the device. If more than 20 of 45 frames take longer than 25 ms, it steps down one and settles. It never steps up, so quality cannot swing back and forth.

## Memory

Six loops through every scene: 54 geometries, 25 textures, 54 programs, 27 MB of script memory, 56 page elements, identical on the second loop and the sixth.

## Also

- Only the world on screen is drawn; two during a hand-over.
- The opening draws nothing at all until it is touched.
- A hidden tab stops completely, sound included.
- No pixels are read back during play. Saving a portrait does it once, without blocking.

## Targets still to be confirmed on real devices

| Device | Target |
|---|---|
| Low-end Android | 30 fps |
| Mid-range phone | 45-60 fps |
| Current phone | 60 fps |
