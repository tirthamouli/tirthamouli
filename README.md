<!-- Generated from observatory.yaml + receipts.json via npm run build. Do not hand-edit. -->

<p>
<picture>
  <source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/hero-mobile-light.svg">
  <source media="(max-width: 600px)" srcset="assets/hero-mobile-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/hero-light.svg">
  <img alt="Tirthamouli Baidya. Distributed systems by day. Agent-built projects by night. Deterministic harnesses, evals, and side projects from Bengaluru (12.97° N, 77.59° E). A glass observatory dome under a star chart, where a constellation sprout's roots transition into gold and cyan circuit traces." src="assets/hero-dark.svg" width="100%">
</picture>
</p>

Hi, I'm Tirthamouli. By day I'm a senior engineer at Google, working on the distributed systems behind data center infrastructure. Mostly I make busy databases calm and big dashboards fast. The details stay behind the badge reader.

I'm also a TypeScript readability reviewer there, so yes, I saw that `any`.

For four and a half years most of my code lived behind a corporate repo. Lately software engineering hit a real inflection point, and I wanted to find out what near-total automation looks like when you hold it to production standards. So this profile is awake again, with a few robots helping out.

Outside work I'm into stories, games, and stargazing, and I tend to look for architecture in everything: data centers, Rubik's cubes, RPG plots, night skies, and at around 2 a.m., free will. Current rabbit hole: does free will survive a deterministic replay harness? Early results are inconclusive.

## How these get built

A big side project doesn't prove much anymore. A credit card and a long weekend can generate forty thousand lines. The hard part now is code you can trust without reading every line of it.

Every project here runs through the same loop. Specs come before code, tests are locked before an agent touches anything, a model from a different family reviews every diff, and evals get the final say. Newer repos stamp commits with trailers recording what ran.

<p>
<picture>
  <source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/pipeline-mobile-light.svg">
  <source media="(max-width: 600px)" srcset="assets/pipeline-mobile-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/pipeline-light.svg">
  <img alt="Seven-stage engineering pipeline: 1 Spec, PRD and invariants written first. 2 Plan, split into stacked commits. 3 Locked tests, tests frozen before any code. 4 Build, agents code to the tests. 5 Cross-review, another family audits the diff. 6 Evals, deterministic suites decide what ships. 7 Receipts, commit trailers record the run." src="assets/pipeline-dark.svg" width="100%">
</picture>
</p>

I pick the problems and own what ships. The agents work inside those guardrails.

## Active projects

<p>
<picture>
  <source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/beds-mobile-light.svg">
  <source media="(max-width: 600px)" srcset="assets/beds-mobile-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/beds-light.svg">
  <img alt="Four project cards. Turn20 (Public, Live): a 3D Rubik's cube studio that solves any scramble in your browser; 794 of 794 tests passing, 6 of 6 eval suites. Project Radish (Private, Active): a local-first workbench for long-running AI work; 118 of 127 agent-run commits, 200 test files, 3 models across 2 families. Lovage (Private, Blueprint): a deterministic Rust story engine for games where characters remember and gossip; 40 Phase 0 commits planned, 5 eval suites designed. Agent Skills (Private, Ongoing): the orchestration harness itself; 15 authored skills, 9 upstream, adapters for Antigravity and Cursor." src="assets/beds-dark.svg" width="100%">
</picture>
</p>

The only public build so far: **[play Turn20 in your browser](https://tirthamouli.github.io/turn_twenty/)**.

<details>
<summary>Read the project cards as plain text</summary>

- **[Turn20](https://github.com/tirthamouli/turn_twenty)** (public, live): a 3D Rubik's cube studio. A from-scratch TypeScript Kociemba solver races an optimal WASM solver, and a camera scanner reads your physical cube. 100% browser, no server. 794 / 794 tests passing, 6 / 6 eval suites (628 synthetic scanner trials). [Play it](https://tirthamouli.github.io/turn_twenty/).
- **Project Radish** (private, active): a local-first workbench for long-running AI work. Threads that remember why you started. TypeScript, Hono, React 19, SQLite. 118 / 127 commits stamped by the harness (93%), 200 test files, 3 models across 2 families.
- **Lovage** (private, blueprint): a deterministic story engine for games. Characters remember, gossip, and can't be sweet-talked off the plot. Written in Rust, fixed-point (no floats), targeting Native, WASM, Mobile, and Cloud. 40 Phase 0 commits planned, 5 eval suites designed.
- **Agent Skills** (private, ongoing): the harness that builds everything above. Spec to plan to stacked commits, tests locked first, cross-family review, model routing. 15 authored skills and 9 upstream, with adapters for Antigravity and Cursor.

</details>

## Receipts

Don't take my word for it. This is what the commit logs and eval reports say. A GitHub Action rebuilds this table daily, and yes, the Action has tests too.

| Project | Harness trailers | Checks |
| :-- | :-- | :-- |
| Project Radish | 118 / 127 (93%) | 200 test files, eval suite in repo |
| Turn20 | 0 / 17 (no tag) | 794 / 794 tests, 6 / 6 evals |
| Lovage | 0 / 2 (plans) | 5 eval suites designed |

Radish's loop runs **3 models across 2 families**: one plans and writes tests, another builds, and a different family reviews. Nobody grades their own homework.

<sub>Updated 27 Dec 2026 via GitHub Actions.</sub>

## Earlier work (2018 to 2022)

<details>
<summary>Older public repos</summary>

- **[binary-tree-visualizer](https://github.com/tirthamouli/binary-tree-visualizer)**: 20 stars, which in 2021 felt like going viral.
- **[sudoku](https://github.com/tirthamouli/sudoku)**: watch backtracking get stuck and unstuck. Weirdly relaxing.
- **[virtual_dom](https://github.com/tirthamouli/virtual_dom)**: I built a virtual DOM to understand React. It worked. I understand React.
- Everything else: older tutorials and weekend experiments.

</details>

## Elsewhere

[radishdojo.com](https://radishdojo.com) and LinkedIn (being refreshed next).

<sub>Views are my own. The robots' views are theirs, and they get reviewed.</sub>
