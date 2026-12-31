# Research notes

References were used for technique and judgement only; every asset here is original.
"Read" means the page was opened. "Listing" means only the search listing or gallery entry was seen.

| # | Reference | Seen | What it changed here |
|---|---|---|---|
| 1 | [Codrops: crumpled paper, Houdini VAT + Three.js](https://tympanus.net/codrops/2026/09/19/crumbled-paper-houdini-vat-threejs/) | Read | Bake the crumple offline (they used 3,500 points x 50 frames), blend frames on the CPU. Ours is simulated by `scripts/bake-crumple.mjs` |
| 2 | [Origami Simulator, A. Ghassaei](https://amandaghassaei.com/projects/origami_simulator) | Read | Stiff length constraints plus soft hinges only along creases |
| 3 | [Fast, Interactive Origami Simulation (paper)](https://erikdemaine.org/papers/OrigamiSimulator_Origami7/) | Listing | Treat edges as bars, folds as hinges |
| 4 | [Non-smooth Developable Geometry for Paper Crumpling, Schreck et al.](https://research.manchester.ac.uk/en/publications/nonsmooth-developable-geometry-for-interactively-animating-paper-/) | Listing | Paper is flat facets meeting at sharp ridges, never rubber |
| 5 | [Folding and Crumpling Adaptive Sheets, Narain et al.](https://history.siggraph.org/?p=108325) | Listing | Plastic creases: a fold remembers itself |
| 6 | [Codrops: papercraft skill](https://tympanus.net/codrops/discover/papercraft/) | Read | Dead-matte card, 24-32 degree lens, fill at a quarter of the key, tinted shadows, hinge overshoot of 8-15% |
| 7 | [La Rosee digital twin](https://www.awwwards.com/a-digital-twin-to-la-rosees-paris-pop-up.html) | Read | Model objects as if folded; prepare later scenes in the background; framing computed per device |
| 8 | [Aimee's Papercraft World](https://www.awwwards.com/sites/aimees-papercraft-world) | Read | A muted, narrow palette reads as handmade |
| 9 | [Miranda Paperfolio](https://www.awwwards.com/niccolo-miranda-paperfolio-wins-sotm-november-2021.html) | Read | Editorial type on paper |
| 10 | [Fornasetti homepage](https://www.awwwards.com/sites/fornasetti-homepage) | Listing | Paper behaviour itself can be the interface |
| 11 | [Ellusion Creative](https://www.awwwards.com/sites/ellusion-creative) | Listing | Compose portrait and landscape separately |
| 12 | [Tiny procedural planet](https://discourse.threejs.org/t/made-a-tiny-procedural-planet/90147) | Read | A planet grown from one person's year is an idea people respond to |
| 13 | [Tiny Planets](https://awesome.ecosyste.ms/projects/github.com%2Fflo-bit%2Ftiny-planets) | Listing | Low-poly terrain with a separate sea shell |
| 14 | [Taking a Line for a Walk](https://experiments.withgoogle.com/taking-a-line-for-a-walk) | Read | Klee's active line: the line is the character's road |
| 15 | [Draw a Cat](https://experiments.withgoogle.com/draw-a-cat) | Listing | One plain instruction is enough |
| 16 | [Foot placement (Khronos tutorial)](https://docs.vulkan.org/tutorial/latest/Advanced_glTF/Procedural_Animation_IK/04_foot_placement.html) | Read | Planted feet with two-bone IK, body height follows the feet |
| 17 | [Tilt-shift introduction](https://digital-photography-school.com/an-introduction-to-tilt-shift-photography/) | Listing | A raised camera and a shallow focal plane read as miniature |

The HAL copy of #4 refused automated access, so only its abstract listing informed this work.

## Decisions

- **Crumple:** a real constraint simulation (inextensible sheet, soft creases, plasticity, self-contact) is run once in Node and baked. The visitor's drawing is a texture on that sheet, so it bends with it.
- **Ball to planet:** the *same mesh* re-spreads into the planet's skin. Nothing is swapped, so the drawing becomes the road.
- **Placement in sheet coordinates:** every tree, house and river is placed on the unfolded sheet, so the world is laid out around the line.
- **Shape before chat:** drawings are simplified to a compact code first and the world is generated from that code, so a shared link rebuilds the identical world.
