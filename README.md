# akpixelart

Your GitHub activity, grown as an animated pixel-art bonsai for your profile README.

In Japanese folklore, spirits live in old trees. Here the tree grows with your
contributions, the leaves take the colors of your languages, and the little spirits turn up
when you keep a streak alive.

| sparse account | medium account | heavy account |
| --- | --- | --- |
| ![sparse](docs/gallery/sparse.gif) | ![medium](docs/gallery/medium.gif) | ![heavy](docs/gallery/heavy.gif) |

These three are rendered from the synthetic fixtures in `fixtures/` (invented accounts, not real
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
  grow:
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
          git diff --cached --quiet || git commit -m "chore: grow the bonsai"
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
node dist/cli.js render --fixture fixtures/medium.json --out activity.gif --scale 3
```

| flag | meaning |
| --- | --- |
| `--user` | GitHub login to draw. The token is read from `GITHUB_TOKEN` |
| `--fixture` | a saved GraphQL response to draw instead of calling the API |
| `--out` | where to write the GIF (default `activity.gif`) |
| `--scale` | whole-number pixel scale from 1 to 8 (default 4) |

The scene is drawn at 160x120 and scaled up, so the default output is 640x480 with 36 frames. On
the synthetic fixtures at the default scale the GIFs are 37758, 158138 and 226751 bytes for the
sparse, medium and heavy accounts.

## How activity becomes a tree

One GraphQL query reads the last year of the contribution calendar and the languages of your
repositories. Everything below is a pure function of that data, so the same account on the same
day always produces the same GIF.

| what you see | where it comes from |
| --- | --- |
| the shape of the tree | your login, lowercased, seeds the random generator: the tree is recognizably yours |
| size and number of branches | total contributions in the window, on a log scale: about 0.2 growth for 28 contributions, 0.7 for 1000, a full tree at 5000 or more |
| leaf colors | the colors GitHub reports for your top three languages, pulled toward green so they still read as foliage |
| blossoms | the current streak: none with no streak, in full bloom at 30 days |
| tree spirits | the best streak in the window: one for 2 days, one more each time it doubles, up to six drawn |
| sky | the most recent day: clear with a sun if it has contributions, overcast if it is empty |
| motion | the tree sways, petals and leaves fall, and the spirits tilt their heads and blink |

A streak is a run of consecutive days with at least one contribution. An empty latest day does
not end the current streak, since that day may not be over yet.

## How it is built

- `src/gif/` is a GIF89a encoder written for this project: indexed frames, a shared palette, LZW
  compression, looping with per-frame delays. Frames after the first store only the rectangle
  that changed. Its tests decode the output with `omggif` (a dev dependency only) and compare
  every pixel.
- `src/art/` holds the seeded PRNG, the pixel canvas and the bonsai: tree geometry in `tree.ts`,
  painting in `paint.ts`, the animation in `scene.ts` and `motion.ts`.
- `src/github/` is the GraphQL query, a validating parser for the response and the streak
  computation.
- `src/mapping.ts` turns an activity into scene parameters.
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
