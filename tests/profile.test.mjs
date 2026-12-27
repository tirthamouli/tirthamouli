import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { verifyContrast } from '../scripts/tokens.mjs';
import { renderAllSvgs } from '../scripts/svg-builder.mjs';
import { renderReadme, formatReceiptDate } from '../scripts/generate.mjs';
import {
  parseCommitTrailers,
  parseTurn20EvalReport,
  mergeReceipts,
} from '../scripts/collect-receipts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS_DIR = join(ROOT, 'assets');
const config = YAML.parse(readFileSync(join(ROOT, 'observatory.yaml'), 'utf8'));
const receipts = JSON.parse(readFileSync(join(ROOT, 'receipts.json'), 'utf8'));
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');

function checkBalancedSvgXml(svg, name) {
  assert.ok(svg.startsWith('<svg '), `${name}: must start with <svg`);
  assert.ok(svg.endsWith('</svg>'), `${name}: must end with </svg>`);

  // Strip <style>...</style> text before tag balancing
  const stripped = svg.replace(/<style>[\s\S]*?<\/style>/g, '');
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  for (const m of stripped.matchAll(tagRe)) {
    const full = m[0];
    const tag = m[1];
    const selfClosing = m[2] === '/';
    if (full.startsWith('</')) {
      const open = stack.pop();
      assert.equal(open, tag, `${name}: mismatched closing tag </${tag}> (expected </${open}>)`);
    } else if (!selfClosing) {
      stack.push(tag);
    }
  }
  assert.equal(stack.length, 0, `${name}: unclosed XML tags: ${stack.join(', ')}`);
}

describe('1. WCAG AA contrast verification', () => {
  it('passes all dark and light palette pairings with zero violations', () => {
    const violations = verifyContrast();
    assert.deepEqual(violations, [], `Contrast violations found:\n${violations.join('\n')}`);
  });
});

describe('2. SVG integrity, security, accessibility, and size budgets', () => {
  const expectedFiles = [
    'hero-dark.svg',
    'hero-light.svg',
    'hero-mobile-dark.svg',
    'hero-mobile-light.svg',
    'pipeline-dark.svg',
    'pipeline-light.svg',
    'pipeline-mobile-dark.svg',
    'pipeline-mobile-light.svg',
    'beds-dark.svg',
    'beds-light.svg',
    'beds-mobile-dark.svg',
    'beds-mobile-light.svg',
    ...config.projects.flatMap((p) => [`packet-${p.id}-dark.svg`, `packet-${p.id}-light.svg`]),
  ];

  it('generates every expected SVG in assets/ within budget and security rules', () => {
    for (const file of expectedFiles) {
      const fullPath = join(ASSETS_DIR, file);
      assert.ok(existsSync(fullPath), `Missing expected SVG: ${file}`);

      const content = readFileSync(fullPath, 'utf8');
      const bytes = Buffer.byteLength(content, 'utf8');
      assert.ok(bytes <= 150 * 1024, `${file} exceeds 150KB (${(bytes / 1024).toFixed(1)}KB)`);

      checkBalancedSvgXml(content, file);
      assert.doesNotMatch(content, /<script[\s>]/i, `${file}: must not contain <script>`);
      assert.doesNotMatch(content, /<foreignObject[\s>]/i, `${file}: must not contain <foreignObject>`);
      assert.doesNotMatch(content, /@import\b/i, `${file}: must not contain @import`);
      // Allow xmlns="http://www.w3.org/2000/svg" only; forbid all other http(s):// URLs
      const withoutXmlns = content.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
      assert.doesNotMatch(withoutXmlns, /https?:\/\//i, `${file}: must not reference external URLs`);

      assert.match(content, /\brole="img"/, `${file}: missing role="img"`);
      assert.match(content, /\baria-label="[^"]+"/, `${file}: missing non-empty aria-label`);
    }
  });
});

describe('3. Deterministic generation', () => {
  it('produces byte-identical SVGs and README across repeated runs', async () => {
    const run1 = await renderAllSvgs(config, receipts);
    const run2 = await renderAllSvgs(config, receipts);
    assert.deepEqual([...run1.keys()], [...run2.keys()]);
    for (const [name, svg1] of run1.entries()) {
      assert.equal(svg1, run2.get(name), `${name} is not byte-identical across runs`);
    }

    const r1 = renderReadme(config, receipts);
    const r2 = renderReadme(config, receipts);
    assert.equal(r1, r2, 'README.md rendering is not deterministic');
    assert.equal(r1, readme, 'Committed README.md matches fresh render');
  });
});

describe('4. Confidentiality and codename guard', () => {
  const forbiddenCodenames = /\b(neon|helium|fable)\b/i;
  const privateRepoLinks = /github\.com\/[^)\s"']*\/(project_radish|lovage|agent-skills)\b/i;
  const rawPrivateRepoIds = /\b(project_radish|agent-skills)\b/i;

  it('contains zero internal model codenames or links to private repos in outputs', () => {
    const receiptsRaw = readFileSync(join(ROOT, 'receipts.json'), 'utf8');
    const targets = [
      ['README.md', readme],
      ['receipts.json', receiptsRaw],
      ...readdirSync(ASSETS_DIR)
        .filter((f) => f.endsWith('.svg'))
        .map((f) => [`assets/${f}`, readFileSync(join(ASSETS_DIR, f), 'utf8')]),
    ];

    for (const [label, text] of targets) {
      assert.doesNotMatch(text, forbiddenCodenames, `${label}: leaked forbidden model codename`);
      assert.doesNotMatch(text, privateRepoLinks, `${label}: leaked link to private repo`);
      assert.doesNotMatch(text, rawPrivateRepoIds, `${label}: leaked private repo slug`);
    }
  });
});

describe('5. README structure, links, and accessibility', () => {
  it('has 3 responsive <picture> blocks, valid assets, alt text, no em dashes, and 3-col Receipts table', () => {
    const pictureMatches = [...readme.matchAll(/<picture>[\s\S]*?<\/picture>/g)];
    assert.equal(pictureMatches.length, 3, 'Expected exactly 3 <picture> blocks');

    for (const [block] of pictureMatches) {
      assert.match(block, /media="\(prefers-color-scheme: light\) and \(max-width: 600px\)"/);
      assert.match(block, /media="\(max-width: 600px\)"/);
      assert.match(block, /media="\(prefers-color-scheme: light\)"/);
      assert.match(block, /<img\s+alt="[^"]+"\s+src="assets\/[^"]+-dark\.svg"/);
    }

    const assetRefs = [...readme.matchAll(/(?:srcset|src)="(assets\/[^"]+\.svg)"/g)].map((m) => m[1]);
    assert.ok(assetRefs.length >= 12, 'Expected at least 12 SVG references');
    for (const rel of assetRefs) {
      assert.ok(existsSync(join(ROOT, rel)), `README references missing asset: ${rel}`);
    }

    assert.doesNotMatch(readme, /—/, 'README must contain zero em dashes');
    assert.match(readme, /\| Project \| Harness trailers \| Checks \|/, 'Expected 3-column Receipts table with Checks header');
    assert.match(readme, /<details>\s*<summary>Read the project cards as plain text<\/summary>/);
    assert.equal(formatReceiptDate('2026-12-27'), '27 Dec 2026');
    assert.match(readme, /<sub>Updated 27 Dec 2026 via GitHub Actions\.<\/sub>/);
  });
});

describe('6. Receipts parser unit tests', () => {
  it('parses commit trailers and anonymizes models strictly into family buckets', () => {
    const commits = [
      {
        commit: {
          message: 'feat: add session replay\n\nRadish-Run: run-101\nRadish-Models: Gemini 2.5 Pro, Claude Opus 4.6',
        },
      },
      {
        commit: {
          message: 'fix: handle timeout\n\nRadish-Run: run-102\nRadish-Models: Gemini 2.5 Flash, Claude Opus 4.6',
        },
      },
      {
        commit: {
          message: 'chore: manual formatting fix',
        },
      },
    ];

    const parsed = parseCommitTrailers(commits, 'Radish-');
    assert.deepEqual(parsed, {
      totalCommits: 3,
      stampedCommits: 2,
      pct: 67,
      modelCount: 3,
      familyCount: 2,
    });
    assert.doesNotMatch(JSON.stringify(parsed), /gemini|claude|pro|opus|flash/i);
  });

  it('parses Turn20 EVAL_REPORT.md metrics', () => {
    const md = `# Turn20 Eval Report\n\n- Eval Suites: 6 / 6 suites passing\n- Unit Tests: 794 / 794 tests passing\n- Scanner benchmark: 628 synthetic scanner trials\n`;
    assert.deepEqual(parseTurn20EvalReport(md), {
      evalSuitesPassed: 6,
      evalSuitesTotal: 6,
      testsPassed: 794,
      testsTotal: 794,
      scannerTrials: 628,
    });
  });

  it('falls back gracefully to baselines when private repo fetch returns null', () => {
    const merged = mergeReceipts(config, {
      radish: null,
      lovage: null,
      turn20: {
        totalCommits: 20,
        stampedCommits: 0,
        testsPassed: 800,
        testsTotal: 800,
        evalSuitesPassed: 6,
        evalSuitesTotal: 6,
        scannerTrials: 640,
      },
    }, '2026-12-28');

    assert.equal(merged.updatedAt, '2026-12-28');
    // Private repos preserved untouched from baseline
    assert.equal(merged.projects.radish.stampedCommits, 118);
    assert.equal(merged.projects.radish.trailersText, '118 / 127 (93%)');
    assert.equal(merged.projects.lovage.totalCommits, 2);
    // Public repo updated cleanly
    assert.equal(merged.projects.turn20.trailersText, '0 / 20 (no tag)');
    assert.equal(merged.projects.turn20.checksText, '800 / 800 tests, 6 / 6 evals');
  });
});

describe('7. Extensibility with a 5th synthetic project', () => {
  it('renders valid SVGs and README when adding a 5th project with default illustration', async () => {
    const extendedConfig = {
      ...config,
      projects: [
        ...config.projects,
        {
          id: 'orion',
          name: 'Orion Replay',
          visibility: 'public',
          status: 'beta',
          repo: 'tirthamouli/orion-replay',
          illustration: 'default',
          desc: [
            'Deterministic trace replayer for distributed',
            'raft clusters in WebAssembly.',
          ],
          specs: [
            ['Core', 'Rust + WASM'],
            ['Tests', '142 / 142 passing'],
            ['Evals', '3 / 3 suites'],
            ['Status', 'Beta'],
          ],
          receipt: { includeInTable: false, baseline: {} },
        },
      ],
    };

    const svgs = await renderAllSvgs(extendedConfig, receipts);
    assert.ok(svgs.has('packet-orion-dark.svg'));
    assert.ok(svgs.has('packet-orion-light.svg'));
    checkBalancedSvgXml(svgs.get('beds-dark.svg'), 'beds-dark.svg (5 projects)');
    checkBalancedSvgXml(svgs.get('beds-mobile-dark.svg'), 'beds-mobile-dark.svg (5 projects)');
    checkBalancedSvgXml(svgs.get('packet-orion-dark.svg'), 'packet-orion-dark.svg');
    assert.match(svgs.get('beds-dark.svg'), /Orion Replay/);

    // 5 projects = 3 desktop rows (taller than 2-row 4-project grid)
    const h4 = Number(readFileSync(join(ASSETS_DIR, 'beds-dark.svg'), 'utf8').match(/height="(\d+)"/)[1]);
    const h5 = Number(svgs.get('beds-dark.svg').match(/height="(\d+)"/)[1]);
    assert.ok(h5 > h4, `Expected 5-project beds height (${h5}) > 4-project height (${h4})`);

    const extReadme = renderReadme(extendedConfig, receipts);
    assert.match(extReadme, /Five project cards\./);
    assert.match(extReadme, /\*\*\[Orion Replay\]\(https:\/\/github\.com\/tirthamouli\/orion-replay\)\*\*/);
  });
});

describe('8. GitHub Actions workflow validation', () => {
  it('has daily schedule, workflow_dispatch, runs npm test before git commit, and guards empty diff', () => {
    const wfPath = join(ROOT, '.github', 'workflows', 'refresh-observatory.yml');
    assert.ok(existsSync(wfPath), 'Workflow file missing');
    const wf = YAML.parse(readFileSync(wfPath, 'utf8'));

    assert.ok(Array.isArray(wf.on.schedule) && wf.on.schedule.length > 0, 'Missing daily schedule cron');
    assert.match(wf.on.schedule[0].cron, /^\d+\s+\d+\s+\*\s+\*\s+\*$/, 'Expected daily cron expression');
    assert.ok('workflow_dispatch' in wf.on, 'Missing workflow_dispatch trigger');

    const refreshSteps = wf.jobs?.refresh?.steps ?? [];
    const testIdx = refreshSteps.findIndex((s) => typeof s.run === 'string' && /\bnpm test\b/.test(s.run));
    const commitIdx = refreshSteps.findIndex((s) => typeof s.run === 'string' && /\bgit commit\b/.test(s.run));

    assert.ok(testIdx >= 0, 'refresh job must run npm test');
    assert.ok(commitIdx >= 0, 'refresh job must have a git commit step');
    assert.ok(testIdx < commitIdx, 'npm test must run BEFORE git commit');

    const commitRun = refreshSteps[commitIdx].run;
    assert.match(commitRun, /git status --porcelain/, 'Commit step must guard against empty diff');
  });
});
