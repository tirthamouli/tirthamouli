import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import YAML from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Maps any model identifier to a strictly anonymized family bucket.
 * Never returns or stores raw model names or codenames.
 */
export function classifyModelFamily(rawModel) {
  const s = String(rawModel ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/(gemini|palm|bard|google)/i.test(s)) return 'gemini';
  if (/(claude|anthropic|opus|sonnet|haiku)/i.test(s)) return 'claude';
  if (/(gpt|openai|\bo[134]\b|codex)/i.test(s)) return 'gpt';
  return 'other';
}

/**
 * Parses commit objects/messages for harness trailers matching `trailerPrefix`
 * (e.g. "Radish-Run:", "Radish-Models:").
 * Returns strictly anonymized counts — never raw model names.
 */
export function parseCommitTrailers(commits, trailerPrefix = 'Radish-') {
  const list = Array.isArray(commits) ? commits : [];
  const prefixRe = new RegExp(`^${escapeRegExp(trailerPrefix)}[A-Za-z0-9_-]+:\\s*(.+)$`, 'im');
  const modelsRe = new RegExp(`^${escapeRegExp(trailerPrefix)}Models?:\\s*(.+)$`, 'gim');

  let stampedCommits = 0;
  const uniqueModels = new Set();
  const uniqueFamilies = new Set();

  for (const item of list) {
    const msg = typeof item === 'string' ? item : (item?.commit?.message ?? item?.message ?? '');
    if (!msg) continue;

    if (prefixRe.test(msg)) {
      stampedCommits++;
    }

    for (const m of msg.matchAll(modelsRe)) {
      const parts = m[1]
        .split(/[,;/|]+/)
        .map((p) => p.trim())
        .filter((p) => p && !/^(none|n\/a|-)$/i.test(p));

      for (const raw of parts) {
        uniqueModels.add(raw.toLowerCase());
        const family = classifyModelFamily(raw);
        if (family) uniqueFamilies.add(family);
      }
    }
  }

  const totalCommits = list.length;
  const pct = totalCommits > 0 ? Math.round((stampedCommits / totalCommits) * 100) : 0;

  return {
    totalCommits,
    stampedCommits,
    pct,
    modelCount: uniqueModels.size,
    familyCount: uniqueFamilies.size,
  };
}

/**
 * Extracts suite, unit test, and scanner trial counts from Turn20's EVAL_REPORT.md.
 */
export function parseTurn20EvalReport(markdown) {
  const text = String(markdown ?? '');

  const suiteMatch =
    text.match(/(?:eval\s*)?suites[^0-9\n]*(\d+)\s*(?:\/|of)\s*(\d+)/i) ||
    text.match(/(\d+)\s*(?:\/|of)\s*(\d+)\s*(?:eval\s*)?suites/i);

  const testMatch =
    text.match(/(?:unit\s*)?tests[^0-9\n]*(\d+)\s*(?:\/|of)\s*(\d+)/i) ||
    text.match(/(\d+)\s*(?:\/|of)\s*(\d+)\s*(?:unit\s*)?tests/i);

  const trialMatch =
    text.match(/(\d[\d,]*)\s*(?:synthetic\s+)?(?:scanner\s+)?trials/i);

  return {
    evalSuitesPassed: suiteMatch ? Number(suiteMatch[1]) : null,
    evalSuitesTotal: suiteMatch ? Number(suiteMatch[2]) : null,
    testsPassed: testMatch ? Number(testMatch[1]) : null,
    testsTotal: testMatch ? Number(testMatch[2]) : null,
    scannerTrials: trialMatch ? Number(trialMatch[1].replace(/,/g, '')) : null,
  };
}

/**
 * Merges live fetched metrics onto observatory.yaml baselines.
 * Preserves baselines cleanly whenever a repo cannot be read (null/403/404).
 */
export function mergeReceipts(config, fetched = {}, dateStr = new Date().toISOString().slice(0, 10)) {
  const projects = {};

  for (const p of config.projects ?? []) {
    const base = { ...(p.receipt?.baseline ?? {}) };
    const live = fetched?.[p.id];

    if (!live || typeof live !== 'object') {
      projects[p.id] = base;
      continue;
    }

    const merged = { ...base };
    const numericKeys = [
      'totalCommits',
      'stampedCommits',
      'pct',
      'modelCount',
      'familyCount',
      'testFiles',
      'testsPassed',
      'testsTotal',
      'evalSuitesPassed',
      'evalSuitesTotal',
      'scannerTrials',
      'evalSuitesDesigned',
    ];

    for (const k of numericKeys) {
      if (typeof live[k] === 'number' && Number.isFinite(live[k])) {
        // Keep baseline model/family counts if live commits yielded 0 parsed models
        if ((k === 'modelCount' || k === 'familyCount') && live[k] === 0 && base[k] > 0) {
          continue;
        }
        merged[k] = live[k];
      }
    }

    if (typeof merged.totalCommits === 'number' && typeof merged.stampedCommits === 'number') {
      if (merged.stampedCommits > 0 && merged.totalCommits > 0) {
        merged.pct = Math.round((merged.stampedCommits / merged.totalCommits) * 100);
        merged.trailersText = `${merged.stampedCommits} / ${merged.totalCommits} (${merged.pct}%)`;
      } else if (merged.tagNote) {
        merged.trailersText = `${merged.stampedCommits} / ${merged.totalCommits} (${merged.tagNote})`;
      } else if (merged.totalCommits > 0) {
        merged.trailersText = `${merged.stampedCommits} / ${merged.totalCommits} (0%)`;
      }
    }

    if (
      typeof merged.testsPassed === 'number' &&
      typeof merged.testsTotal === 'number' &&
      typeof merged.evalSuitesPassed === 'number' &&
      typeof merged.evalSuitesTotal === 'number'
    ) {
      merged.checksText = `${merged.testsPassed} / ${merged.testsTotal} tests, ${merged.evalSuitesPassed} / ${merged.evalSuitesTotal} evals`;
    } else if (typeof merged.testFiles === 'number') {
      merged.checksText = `${merged.testFiles} test files, eval suite in repo`;
    } else if (typeof merged.evalSuitesDesigned === 'number') {
      merged.checksText = `${merged.evalSuitesDesigned} eval suites designed`;
    }

    projects[p.id] = merged;
  }

  return {
    updatedAt: dateStr,
    projects,
  };
}

function githubHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'tirthamouli-observatory',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchJson(url, token) {
  const res = await fetch(url, { headers: githubHeaders(token) });
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    return { status: res.status, data: null, link: null };
  }
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return { status: res.status, data: await res.json(), link: res.headers.get('link') };
}

function nextLinkUrl(linkHeader) {
  if (!linkHeader) return null;
  const m = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
  return m ? m[1] : null;
}

async function fetchAllCommits(repo, token, maxPages = 50) {
  const commits = [];
  let url = `https://api.github.com/repos/${repo}/commits?per_page=100`;
  for (let page = 0; page < maxPages && url; page++) {
    const { data, link } = await fetchJson(url, token);
    if (!data || !Array.isArray(data)) return page === 0 ? null : commits;
    commits.push(...data);
    url = nextLinkUrl(link);
  }
  return commits;
}

async function fetchTestFileCount(repo, pattern, token) {
  const { data: repoInfo } = await fetchJson(`https://api.github.com/repos/${repo}`, token);
  const branch = repoInfo?.default_branch;
  if (!branch) return null;
  const { data: treeData } = await fetchJson(
    `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    token,
  );
  if (!treeData?.tree || !Array.isArray(treeData.tree)) return null;
  const re = new RegExp(pattern, 'i');
  return treeData.tree.filter((node) => node.type === 'blob' && re.test(node.path)).length;
}

async function fetchFileContent(repo, filePath, token) {
  const { data } = await fetchJson(
    `https://api.github.com/repos/${repo}/contents/${filePath}`,
    token,
  );
  if (!data?.content) return null;
  return Buffer.from(data.content, 'base64').toString('utf8');
}

async function collectFromGitHub(config) {
  const token = process.env.RECEIPTS_PAT || process.env.GITHUB_TOKEN || '';
  const fetched = {};

  for (const p of config.projects ?? []) {
    if (!p.repo || p.receipt?.includeInTable === false) continue;

    try {
      const commits = await fetchAllCommits(p.repo, token);
      if (!commits) {
        console.log(`[collect] ${p.id}: skipped (unreadable or private without RECEIPTS_PAT)`);
        fetched[p.id] = null;
        continue;
      }

      const live = p.receipt?.trailerPrefix
        ? parseCommitTrailers(commits, p.receipt.trailerPrefix)
        : { totalCommits: commits.length, stampedCommits: 0 };

      if (p.receipt?.testFilePattern) {
        const testFiles = await fetchTestFileCount(p.repo, p.receipt.testFilePattern, token);
        if (typeof testFiles === 'number') live.testFiles = testFiles;
      }

      if (p.receipt?.evalReportPath) {
        const md = await fetchFileContent(p.repo, p.receipt.evalReportPath, token);
        if (md) {
          Object.assign(live, parseTurn20EvalReport(md));
        }
      }

      fetched[p.id] = live;
      console.log(`[collect] ${p.id}: collected ${commits.length} commits`);
    } catch (err) {
      console.warn(`[collect] ${p.id}: fallback to baseline (${err.message})`);
      fetched[p.id] = null;
    }
  }

  return fetched;
}

async function main() {
  const configPath = join(ROOT, 'observatory.yaml');
  const receiptsPath = join(ROOT, 'receipts.json');
  const config = YAML.parse(readFileSync(configPath, 'utf8'));

  const fetched = await collectFromGitHub(config);
  const existing = existsSync(receiptsPath)
    ? JSON.parse(readFileSync(receiptsPath, 'utf8'))
    : null;

  const hasLive = Object.values(fetched).some((v) => v !== null);
  const dateStr = hasLive
    ? new Date().toISOString().slice(0, 10)
    : (existing?.updatedAt ?? new Date().toISOString().slice(0, 10));

  const merged = mergeReceipts(config, fetched, dateStr);
  writeFileSync(receiptsPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  console.log(`[collect] wrote receipts.json (updatedAt: ${merged.updatedAt})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
