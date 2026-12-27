# Observatory Profile Guide

This repository generates `README.md` and all dark/light/mobile SVGs in `assets/` from a single source of truth (`observatory.yaml`) plus the daily metrics snapshot (`receipts.json`).

## Adding a New Project

1. Open `observatory.yaml` and append a new entry under `projects`:
   ```yaml
   - id: my-project
     name: My Project
     visibility: public # or private
     status: active
     repo: tirthamouli/my-project
     liveUrl: https://tirthamouli.github.io/my-project/ # optional
     illustration: default # cube | radish | umbel | graft | default
     desc:
       - Short first line describing the project.
       - Second line kept concise for the card.
     specs:
       - [Stack, TypeScript, Node 22]
       - [Tests, 120 / 120 passing]
       - [Status, Active]
       - [License, MIT]
   ```
2. Rebuild and verify locally:
   ```bash
   npm run build && npm test
   ```
   The 2-column desktop grid (`beds-{dark,light}.svg`) and mobile stack (`beds-mobile-{dark,light}.svg`) expand automatically, and any unknown or `"default"` illustration renders a star-constellation fallback plate.

## Daily Receipts Automation

`.github/workflows/refresh-observatory.yml` runs daily at 02:00 UTC (`schedule`) and on manual `workflow_dispatch`:
- Public repositories are queried with the default `GITHUB_TOKEN`.
- To include live commit-trailer and test-file counts from private repositories, add a fine-grained read-only repository secret named `RECEIPTS_PAT` (Contents: Read-only on the selected private repos).
- If `RECEIPTS_PAT` is absent or a private repo cannot be read, `scripts/collect-receipts.mjs` preserves the committed baseline in `observatory.yaml` without failing CI.
- `npm test` always runs before any automated commit, checking WCAG AA contrast, SVG security/size budgets, determinism, and confidentiality guards.
