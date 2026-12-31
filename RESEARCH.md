# Research

What was looked at before building, and what it changed. Nothing here was copied: no code, assets or scenes.

## Read directly

| Source | What it taught | What it became |
|---|---|---|
| alexharri.com, "ASCII rendering" | Characters have shape. Six sampling circles per cell and nearest-shape lookup keep edges sharp; raising contrast per cell separates them | The core of `ASCIIEngine`: six-region shape vectors for 95 glyphs, searched on the graphics card |
| Monotype Mirror, Faceify, collidingscopes, ascii-things.dev, horizonx liquid lens | Brightness ramps make webcams look like noise; type weight and a stable grid make them look like portraits; touch should move material, not trigger effects | `WordPortrait`: three weights, words that never move from their places, per-letter springs |
| adrondak video-ASCII-webMaker | Measure the ink of each glyph; a stability setting stops flicker | Measured glyph shapes, and a preference for keeping the previous frame's character |
| Google, 100,000 Stars / galactic neighbourhood | Scale is felt when one object stays in view while everything around it changes size | Every transition holds one anchor: the galaxy core, the Sun, Earth, the gold point, the person |
| *Powers of Ten* (via Wikipedia) | A factor of ten every ten seconds outward, every two seconds back | The reverse journey is several times faster than the way in |
| JPL, Approximate Positions of the Planets | Orbital elements valid 1800-2050 | Planets stand where they really are on the day of the visit |
| MDN WebGL best practices | Avoid synchronous readbacks, compile in parallel, cap resolution | No readbacks during play, background compilation, capped pixel density |
| Codrops and Awwwards front pages | What current award-level work looks like, and what is overused | One gesture, one camera, almost no interface |

## Seen in search results, not read in full

Codrops on shape-aware ASCII in Three.js and on GPGPU particles; web.dev on 100,000 Stars and on animating a million letters; Gaia Sky on density-wave galaxies; mikolalysenko on surface nets; WebKit bugs 216010 and 247240 on float render targets. They pointed at approaches and known problems. The implementations here were worked out independently.

## Could not be opened

Eames Office, one Codrops article on ASCII with OGL, and one CodePen refused or failed. Nothing relies on them.

## Decisions

- **Shape over brightness.** A dark coat against a dark sky needs an outline, not a grey level.
- **Characters off the grid.** A strict grid makes everything look like a filter. Dust, snow, fire, steam and digits are individual glyphs in 3D space.
- **Worlds as functions of time.** Exact seeking made it possible to inspect any frame, and removed the need for GSAP.
- **A sculpted figure.** Built from distance fields rather than a downloaded model, so its face could be designed for cells a few pixels wide.
- **Seasons share one rooftop.** The year passes around someone, instead of cutting to other places.
