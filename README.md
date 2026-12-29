# AtomiTron

<img width="120" height="120" alt="AtomiTron icon" src="app/public/apple-touch-icon.png"/>

**Learn the chemistry of atoms**

**[Open AtomiTron →](https://jarretmorton.github.io/AtomiTron/)** Built for an
iPad in Safari; it works in any modern browser.

AtomiTron is an interactive chemistry explorer for a young learner. Start at the
periodic table, combine elements, and dig as deep as curiosity goes. Every fact
links to a whitelisted source (PubChem, NIST Chemistry WebBook, or LibreTexts
Chemistry), and nothing ships without a passing verification record.

<img src="docs/screenshots/table.png" width="640" alt="The periodic table on an iPad in landscape, each element marked metal, semi-metal or non-metal with a matching symbol">

<img src="docs/screenshots/element.png" width="316" alt="Sodium's page: its atom drawn with protons, neutrons and electrons, and each number with its source link"> <img src="docs/screenshots/combine.png" width="316" alt="The full result for sodium and chlorine: a hazard note, what happens, and the starting substances and product, each with a source link">

## Features

- **Table:** all 118 elements, each marked metal, semi-metal or non-metal by a symbol as well as a color.
- **Element pages:** the atom drawn in 2D or 3D, its numbers and what they mean, and its history and uses.
- **Combine:** press and hold an element on the table, then tap another. The reaction plays out atom by atom, and can be dragged forward or back. Below it: what happens, why, how much energy it takes or gives off, and a hazard note where one is needed.
- **Journal:** not built yet.
- **Light, Dark and System,** in Settings (the gear), chosen per device.

## How facts are verified

A wrong fact is the worst bug a tool for a child can have, so anything that
can't be verified is left out rather than guessed. Each fact is checked in one
of three ways ([methodology](verification/methodology.md)):

- **Read by code.** Numbers and short values (atomic weight, melting point,
  density and so on) are read from PubChem's structured data and compared with
  the claim. Where PubChem's contributors disagree on a melting or boiling
  point, the NIST WebBook breaks the tie; where it can't, the value is left out.
- **Checked by three AI verifiers.** Written statements (an element's history
  and uses, the explanations beside its numbers) are drafted from one cited
  passage. Three independent verifiers, run through the Claude API, each see
  only the statement and the passage. A statement ships only if all three
  support it and each quotes the passage word for word.
- **Derived by code.** Counts such as neutrons and valence electrons are
  calculated from other verified facts by named rules, and recalculated on
  every build.

The build won't deploy if any fact the app can show lacks a passing record.

Where it stands:

- **Elements** ([report, 2026-11-15](verification/reports/elements-2026-11-15.md)):
  all 118, with 3,835 facts. 66 values are left out, each listed with the reason.
- **Reactions** ([report, 2026-11-16](verification/reports/reactions-2026-11-16.md)):
  49 reactions and 57 compounds to combine, with 925 facts between them.
  Reaction energies are calculated from NIST formation enthalpies, with the
  math shown.
- **Human spot check** ([checkpoint 1, 2026-11-15](verification/spot-reviews/checkpoint-1.md)):
  25 facts drawn at random from the 3,150 published at the time, weighted
  toward the kinds most likely to hide a mistake. The reviewer, working only
  from the app's source links, agreed with the pipeline on 21 of the 24 that
  could be checked. The follow-up found no wrong values: the 3 mismatches were
  derived counts that were hard to check from their source.

Every run's drafts, verdicts and reports are in
[verification/agent-runs/](verification/agent-runs/), and the prompts are in
[pipeline/prompts/](pipeline/prompts/).

## Add to your Home Screen

- **iPhone or iPad (Safari):** Share → **Add to Home Screen**
- **Android (Chrome or Edge):** ⋮ → **Add to Home screen**, or **Install app**

It needs an internet connection, even when installed.

## Data and backup

There is no account, no server and no tracking. The app keeps only
your Appearance and temperature unit choices, in that browser, so there is nothing
to back up yet. The journal
will come with its own backup.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # schema tests + verified-data gate
npm run build      # typecheck, then build to dist/
npm run preview    # serve the built site
```

- Spec: [docs/requirements.md](docs/requirements.md)
- Project rules: [CLAUDE.md](CLAUDE.md)
- Data schema: [data/schema/](data/schema/)

### Icons

`app/public/icon.svg` is the master. Regenerate the PNGs with
`python scripts/make_icons.py` (needs Pillow).

## Deploy to GitHub Pages

Live at <https://jarretmorton.github.io/AtomiTron/>, on the same host as RockID
and Addonaut. Unlike those, AtomiTron has a build step, so it deploys through
GitHub Actions instead of straight from the branch.

1. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main`. [The workflow](.github/workflows/deploy.yml) runs the tests,
   builds, and publishes `dist/`. If any test fails, nothing deploys.

Pull requests run the tests and the build but don't deploy.

## License

MIT. See [LICENSE](LICENSE).
