# akpixelart

Your GitHub activity as an animated monochrome poster for your profile README. The whole image is a
dense field of tiny dot-matrix glyphs in one ink color on near black. Shapes appear through density
and through empty space, never through color. The look is the `cosmos` theme, the only theme.

| dust | comet | planet |
| --- | --- | --- |
| ![dust](docs/gallery/dust.gif) | ![comet](docs/gallery/comet.gif) | ![planet](docs/gallery/planet.gif) |

| star | black hole |
| --- | --- |
| ![star](docs/gallery/star.gif) | ![black hole](docs/gallery/black-hole.gif) |

These are rendered from the synthetic fixtures in `fixtures/` (invented accounts, not real
people). Regenerate them with `npm run gallery`.

## Use it as a GitHub Action

In your profile repository (the one named after your username), save this as
`.github/workflows/akpixelart.yml`. It is also in `examples/akpixelart.yml`.

```yaml
name: akpixelart

on:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  draw:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ashw1nkumars/akpixelart@main
        with:
          out: activity.gif
      - name: Commit the new GIF
        run: |
          git config user.name "akpixelart"
          git config user.email "akpixelart@users.noreply.github.com"
          git add activity.gif
          git diff --cached --quiet || git commit -m "chore: update activity art"
          git push
```

Then show it in your profile README:

```markdown
![akpixelart](activity.gif)
```

Inputs:

| input | default | meaning |
| --- | --- | --- |
| `user` | owner of the repository running the workflow | GitHub login to draw |
| `theme` | `cosmos` | artwork to draw (`cosmos` is the only theme) |
| `thresholds` | `30,135,600,2700` | cosmos stage limits, see below |
| `out` | `activity.gif` | path of the GIF to write |
| `ink` | `#e9e9e9` | glyph color as a hex value |
| `background` | `#0a0a0c` | background color as a hex value |
| `scale` | `2` | whole-number scale, 1 to 4 |
| `token` | `github.token` | token used to read contributions |

The default workflow token can only see public contributions. To include private ones, create a
personal access token that can read your profile, store it as a repository secret and pass it as
`token: ${{ secrets.AKPIXELART_TOKEN }}`. The Action has one output, `path`.

## Use it as a CLI

Node 20 or newer is required.

```
git clone https://github.com/ashw1nkumars/akpixelart.git
cd akpixelart
npm ci
npm run build

GITHUB_TOKEN=<token> node dist/cli.js render --user <login> --out activity.gif
node dist/cli.js render --fixture fixtures/medium.json --ink '#9fe870' --scale 1
```

| flag | meaning |
| --- | --- |
| `--user` | GitHub login to draw. The token is read from `GITHUB_TOKEN` |
| `--fixture` | a saved GraphQL response to draw instead of calling the API |
| `--theme` | artwork to draw: `cosmos` (the default and only theme) |
| `--thresholds` | cosmos stage limits as four increasing numbers |
| `--out` | where to write the GIF (default `activity.gif`) |
| `--ink` | glyph color as hex (default `#e9e9e9`) |
| `--background` | background color as hex (default `#0a0a0c`) |
| `--scale` | whole-number scale from 1 to 4 (default 2) |

The scene is drawn at 480x300 and scaled up, so the default output is 960x600. Measured on the
synthetic fixtures at the default scale, the cosmos GIFs (48 frames) are 550580 bytes for the dust
account up to 1243449 bytes for the star account.

## The glyph field

The image is a grid of 80 by 37 cells. A cell is 6x8 pixels: a 5x7 dot glyph, where every lit dot is
a single pixel, plus a one pixel gutter. The leftover four pixel rows at the bottom stay empty.
There are exactly three colors: the background, the ink, and a dim ink at 45 percent that is used
for the two lowest non-empty density levels.

The scene is a scalar intensity field `I(x, y, t)` between 0 and 1, sampled at each cell center. A
cell shows a glyph from the density bucket nearest `I * 7`:

| bucket | what it is |
| --- | --- |
| 0 | the empty cell |
| 1 to 7 | about 40 glyphs sorted by how many dots they light: digits, `= + x / \ < > { } [ ] ( ) ; : # * %`, a filled diamond, a ring, three bars, a cross-hatch, and the capital letters that spell your top language names |

Which glyph of a bucket a cell uses comes from a stable hash of its position. One cell in eight
picks a new glyph every 12 frames, so the texture shimmers slowly instead of flickering. Cells never
move; only intensity does. The GIF has 48 frames and loops without a seam.

The low background is value noise between 0.10 and 0.22, so the field is never empty. Each stage is
drawn only as intensity on top of it.

## The cosmos theme

A body in deep space evolves with the total contributions of the last year: a speck of dust, then
a comet, a planet, a star and finally a black hole. The limits are spaced about 4.5x apart, so each
stage covers a similar width on a log scale.

| stage | contributions in the last year (default) | how it is drawn |
| --- | --- | --- |
| dust | below 30 | one soft cluster a few cells wide, peak 0.6 |
| comet | 30 to 134 | a dense nucleus with a long tail that fades along one direction |
| planet | 135 to 599 | a disc lit from one side, with a bright limb, and a thin tilted ring |
| star | 600 to 2699 | a dense disc with a soft corona and eight thin rays |
| black hole | 2700 or more | an empty disc cut out of a raised field, hugged by a ring of full intensity, with a tilted accretion ellipse |

Change the limits with four increasing whole numbers: `--thresholds 50,200,800,3000` on the CLI or
the `thresholds` input of the Action.

Every active day in the last year is a small bump of intensity moving on an orbit around the body:

| property | comes from |
| --- | --- |
| bump height | that day's count, from 0.2 for one contribution up to 0.65 |
| orbit | how long ago the day was: three lanes by age (122 and 244 days), the newest on the innermost lane |
| speed | inner lanes are faster: 4, 2 or 1 whole turns per loop |
| summed height | capped at 0.3, so a busy year reads as bright bands and not a blob |

The current streak raises the intensity of one ring of cells just inside the innermost lane.

The readout sits in strips of empty cells in the same dot font, in full ink: the account name at the
top left, the stage name at the top right, and three filled dots with the contribution count at the
bottom right.

A streak is a run of consecutive days with at least one contribution. An empty latest day does not
end the current streak, since that day may not be over yet. Everything is a pure function of the
last year of data, so the same account on the same day always produces the same GIF.

## How it is built

- `src/gif/` is a GIF89a encoder written for this project: indexed frames, a shared palette, LZW
  compression, looping with per-frame delays. Frames after the first store only the rectangle
  that changed. Its tests decode the output with `omggif` (a dev dependency only) and compare
  every pixel.
- `src/github/` is the GraphQL query, a validating parser for the response and the streak
  computation.
- `src/art/` holds the pieces every theme shares: the seeded PRNG, the pixel canvas, color parsing
  and the 5x7 dot-matrix font.
- `src/themes/` has one folder per theme behind a small `Theme` interface (a name and a function
  from activity to animation) and a registry. To add a theme, implement `Theme` in a new folder and
  add it to the list in `src/themes/index.ts`. `cosmos/` holds the intensity fields, the orbiting
  bumps, the glyph buckets and the readout.
- There are no runtime dependencies. `dist/` is committed so the Action can run from a checkout,
  and CI fails if it is out of date.

## Development

```
npm ci
npm run check   # lint, typecheck, tests, build
```

Tests use only synthetic data. `scripts/make-fixtures.mjs` regenerates the fixtures from a seeded
generator.

## License

MIT. See `LICENSE`.
