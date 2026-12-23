# akpixelart

Your GitHub activity as animated pixel art for your profile README. Artwork comes in themes,
chosen with `--theme` or the Action's `theme` input. The default is `cosmos`.

| dust | comet | planet |
| --- | --- | --- |
| ![dust](docs/gallery/dust.gif) | ![comet](docs/gallery/comet.gif) | ![planet](docs/gallery/planet.gif) |

| star | black hole | bonsai theme |
| --- | --- | --- |
| ![star](docs/gallery/star.gif) | ![black hole](docs/gallery/black-hole.gif) | ![bonsai](docs/gallery/bonsai.gif) |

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
| `theme` | `cosmos` | artwork to draw: `cosmos` or `bonsai` |
| `thresholds` | `30,135,600,2700` | cosmos stage limits, see below |
| `out` | `activity.gif` | path of the GIF to write |
| `scale` | `4` | whole-number pixel scale, 1 to 8 |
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
node dist/cli.js render --fixture fixtures/medium.json --theme bonsai --scale 3
```

| flag | meaning |
| --- | --- |
| `--user` | GitHub login to draw. The token is read from `GITHUB_TOKEN` |
| `--fixture` | a saved GraphQL response to draw instead of calling the API |
| `--theme` | artwork to draw: `cosmos` (default) or `bonsai` |
| `--thresholds` | cosmos stage limits as four increasing numbers |
| `--out` | where to write the GIF (default `activity.gif`) |
| `--scale` | whole-number pixel scale from 1 to 8 (default 4) |

The scene is drawn at 160x120 and scaled up, so the default output is 640x480. Measured on the
synthetic fixtures at the default scale, the cosmos GIFs (48 frames) are 162504 bytes for the dust
account up to 704480 bytes for the black hole account.

## The cosmos theme

A body in deep space evolves with the total contributions of the last year: a speck of dust, then
a comet, a planet, a star and finally a black hole. The limits are spaced about 4.5x apart, so each
stage covers a similar width on a log scale.

| stage | contributions in the last year (default) |
| --- | --- |
| dust | below 30 |
| comet | 30 to 134 |
| planet | 135 to 599 |
| star | 600 to 2699 |
| black hole | 2700 or more |

Change the limits with four increasing whole numbers: `--thresholds 50,200,800,3000` on the CLI or
the `thresholds` input of the Action.

Every active day in the last year is one particle orbiting the body:

| property | comes from |
| --- | --- |
| brightness | that day's count: 1 to 2 dim, 3 to 6 medium, 7 or more bright |
| size | 1 to 3 is a single pixel, 4 to 9 a 2x2 block, 10 or more a plus shape |
| orbit radius | how long ago the day was: the newest day is on the innermost orbit |
| speed | inner orbits are faster: 4, 3, 2 or 1 whole turns per loop by age (14, 60 and 160 days) |
| color | the top three languages, picked in proportion to repository size |

The current streak brightens the days inside it by one level and lights a ring of rotating dashes
just outside the streak's orbits (dim from 1 day, brighter from 7, a double ring from 30). A small
pixel-font readout shows the stage name and the contribution count. Every speed is a whole number
of turns per loop, so the 48 frame GIF loops without a seam.

A streak is a run of consecutive days with at least one contribution. An empty latest day does not
end the current streak, since that day may not be over yet. Everything is a pure function of the
last year of data, so the same account on the same day always produces the same GIF.

## The bonsai theme

`--theme bonsai` grows a potted tree with leaves in the colors of your languages and little
spirits (the tree spirits of Japanese folklore) that turn up when you keep a streak alive.

| what you see | where it comes from |
| --- | --- |
| the shape of the tree | your login, lowercased, seeds the random generator |
| size and number of branches | total contributions, log scale: about 0.2 growth for 28 contributions, 0.7 for 1000, a full tree at 5000 or more |
| leaf colors | the colors GitHub reports for your top three languages, pulled toward green |
| blossoms | the current streak: none with no streak, in full bloom at 30 days |
| tree spirits | the best streak: one for 2 days, one more each time it doubles, up to six drawn |
| sky | the most recent day: clear if it has contributions, overcast if it is empty |

## How it is built

- `src/gif/` is a GIF89a encoder written for this project: indexed frames, a shared palette, LZW
  compression, looping with per-frame delays. Frames after the first store only the rectangle
  that changed. Its tests decode the output with `omggif` (a dev dependency only) and compare
  every pixel.
- `src/github/` is the GraphQL query, a validating parser for the response and the streak
  computation.
- `src/art/` holds the pieces every theme shares: the seeded PRNG, the pixel canvas, ordered
  dithering, color parsing and a 3x5 pixel font.
- `src/themes/` has one folder per theme behind a small `Theme` interface (a name and a function
  from activity to animation) and a registry. To add a theme, implement `Theme` in a new folder and
  add it to the list in `src/themes/index.ts`. `cosmos/` holds the bodies, particles and readout;
  `bonsai/` holds the tree.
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
