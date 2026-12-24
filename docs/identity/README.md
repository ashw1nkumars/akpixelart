# Identity reel

## v2 (current)

`v2/reel.svg` is the motion identity of akpixelart: 9 scenes in 27.8 seconds, looping. It is drawn
in code (SVG and CSS, no video, no script), so GitHub plays it inline. `v2/reel.mp4` is the same reel
at 2560x1440 and 30 fps for sharing, and `v2/poster.png` is its closing frame. With reduced motion
turned on, the SVG shows the closing frame as a still.

Scenes:
1. Density (intro): a field of sparse characters; the letters `akpx` condense out of it as the characters inside the letterforms turn dense (`= + *`, then `# % @`) through an animated mask, then resolve to the solid mark.
2. Glyph field: a planet, its ring and orbit lanes in a field of density glyphs, with an empty moat around the body and a few cells swapping glyphs. The account name `PLANET-PIA` decodes into place from scrambled characters. The readout (account, stage, dots and count) is the `planet-pia` synthetic fixture.
3. Orbit lanes: one dot per active day on three lanes, one lane per 122 days; inner lanes turn 4, 2 and 1 times per loop.
4. Five stages: dust, comet, planet, star and black hole as glyph fields, with the default thresholds on split-flap rows that flip into place as each stage comes up, and the synthetic fixture drawn for each stage.
5. CLI: the two render commands from the README, with the real output lines for the `steady-sky` fixture.
6. GIF facts: 36 frames and a seamless loop, 960 x 600, 82,495 to 228,975 bytes (36, 82,495 and 228,975 roll into place as odometers and land on the exact values), the hand-written GIF89a encoder with LZW.
7. Spec sheet: language, runtime, bundler, tests, runtime dependencies, colors and the Action.
8. Stages: the five stage names cut fast; DUST, COMET, PLANET and STAR run a wave of weight (300 to 800) along the letters, BLACK HOLE is set in 800.
9. Black hole (outro): the field swirls inward in rings of glyphs around an empty moat, and the mark, name, tagline and repo URL sit in the hole. The tagline is the one from the first reel (the last year of contributions as a glyph-field poster, as `README.md` describes it); the swirl is drawn for the reel and carries no data.

Effects used (drawn for the reel, no data): odometer, decode, split-flap rows and weight wave.

Every figure in the reel comes from this repository: the stage thresholds, the lane length of 122 days and the turns per loop (`README.md`, `src/themes/cosmos/orbit.ts`),
the 36 frames (`src/themes/cosmos/index.ts`), the GIF sizes and 960 x 600 (`docs/gallery/*.gif`), the
fixture names and counts (`fixtures/*.json`), the CLI output lines (running `node dist/cli.js render
--fixture fixtures/medium.json` at scale 1 and at the default scale), and the stack
(`package.json`, `action.yml`). The fixtures are synthetic, invented accounts. The thresholds are
defaults and can be changed with `--thresholds`. The glyph shapes in the reel are drawn for the
reel and are not frames of the real GIFs.

Type is Geist Mono (SIL Open Font License 1.1), converted to outlines.

## First cut

The first cut (10 scenes in 26.9 seconds at 1920x1080 and 30 fps, with the typed wordmark, the paper and ink lockups and the closing lockup) is kept unchanged next to it: `reel.svg`, `reel.mp4` and `poster.png` in this folder.
