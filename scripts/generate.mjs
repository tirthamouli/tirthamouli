import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import YAML from 'yaml';
import { buildAllSvgs, interpolate } from './svg-builder.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COUNT_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/**
 * Formats an ISO date string (YYYY-MM-DD) as "DD Mon YYYY" (e.g. "27 Dec 2026").
 */
export function formatReceiptDate(isoDate) {
  const m = String(isoDate ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate ?? '');
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const mon = MONTHS[monthIdx] ?? m[2];
  return `${day} ${mon} ${year}`;
}

function projectVars(p, receipts) {
  return {
    ...(p.receipt?.baseline ?? {}),
    ...(receipts?.projects?.[p.id] ?? {}),
  };
}

function buildBedsAlt(projects, receipts) {
  const countWord = COUNT_WORDS[projects.length] ?? String(projects.length);
  const noun = projects.length === 1 ? 'project card' : 'project cards';
  const summaries = projects.map((p) => {
    const vars = projectVars(p, receipts);
    if (p.altSummary) return interpolate(p.altSummary, vars);
    const vis = `${p.visibility.charAt(0).toUpperCase()}${p.visibility.slice(1)}`;
    const st = `${p.status.charAt(0).toUpperCase()}${p.status.slice(1)}`;
    return `${p.name} (${vis}, ${st}): ${p.desc.join(' ')}`;
  });
  return `${countWord} ${noun}. ${summaries.join(' ')}`;
}

function renderPicture(baseName, alt) {
  return `<p>
<picture>
  <source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/${baseName}-mobile-light.svg">
  <source media="(max-width: 600px)" srcset="assets/${baseName}-mobile-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/${baseName}-light.svg">
  <img alt="${alt}" src="assets/${baseName}-dark.svg" width="100%">
</picture>
</p>`;
}

function renderProjectBullet(p, receipts) {
  const vars = projectVars(p, receipts);
  const isPublic = p.visibility === 'public' && p.repo;
  const label = isPublic
    ? `**[${p.name}](https://github.com/${p.repo})**`
    : `**${p.name}**`;
  const body = p.plainText
    ? interpolate(p.plainText, vars)
    : p.desc.join(' ');
  const liveSuffix = isPublic && p.liveUrl
    ? ` [${p.liveLinkLabel ?? 'Live'}](${p.liveUrl}).`
    : '';
  return `- ${label} (${p.visibility}, ${p.status}): ${body}${liveSuffix}`;
}

/**
 * Pure README renderer matching the approved Night Observatory layout.
 */
export function renderReadme(config, receipts) {
  const { profile, projects } = config;
  const lines = [];

  lines.push('<!-- Generated from observatory.yaml + receipts.json via npm run build. Do not hand-edit. -->');
  lines.push('');
  lines.push(renderPicture('hero', profile.heroAlt));
  lines.push('');

  for (const para of profile.intro) {
    lines.push(para);
    lines.push('');
  }

  lines.push(`## ${profile.thesis.heading}`);
  lines.push('');
  for (const para of profile.thesis.paragraphs) {
    lines.push(para);
    lines.push('');
  }
  lines.push(renderPicture('pipeline', profile.thesis.pipelineAlt));
  lines.push('');
  lines.push(profile.thesis.closing);
  lines.push('');

  lines.push(`## ${profile.projectsSection.heading}`);
  lines.push('');
  lines.push(renderPicture('beds', buildBedsAlt(projects, receipts)));
  lines.push('');
  lines.push(profile.projectsSection.callout);
  lines.push('');
  lines.push('<details>');
  lines.push(`<summary>${profile.projectsSection.plainTextSummary}</summary>`);
  lines.push('');
  for (const p of projects) {
    lines.push(renderProjectBullet(p, receipts));
  }
  lines.push('');
  lines.push('</details>');
  lines.push('');

  lines.push(`## ${profile.receiptsSection.heading}`);
  lines.push('');
  lines.push(profile.receiptsSection.intro);
  lines.push('');
  lines.push('| Project | Harness trailers | Checks |');
  lines.push('| :-- | :-- | :-- |');

  const tableProjects = projects
    .filter((p) => p.receipt?.includeInTable)
    .sort((a, b) => (a.receipt?.tableOrder ?? 99) - (b.receipt?.tableOrder ?? 99));

  for (const p of tableProjects) {
    const r = projectVars(p, receipts);
    lines.push(`| ${p.name} | ${r.trailersText ?? 'n/a'} | ${r.checksText ?? 'n/a'} |`);
  }
  lines.push('');

  const radishProject = projects.find((p) => p.id === 'radish');
  const radishVars = radishProject ? projectVars(radishProject, receipts) : { modelCount: 3, familyCount: 2 };
  lines.push(interpolate(profile.receiptsSection.footnoteTemplate, radishVars));
  lines.push('');
  lines.push(`<sub>Updated ${formatReceiptDate(receipts.updatedAt)} via GitHub Actions.</sub>`);
  lines.push('');

  lines.push(`## ${profile.earlierWork.heading}`);
  lines.push('');
  lines.push('<details>');
  lines.push(`<summary>${profile.earlierWork.summary}</summary>`);
  lines.push('');
  for (const item of profile.earlierWork.items) {
    if (item.plain) {
      lines.push(`- ${item.plain}`);
    } else {
      lines.push(`- **[${item.name}](${item.url})**: ${item.note}`);
    }
  }
  lines.push('');
  lines.push('</details>');
  lines.push('');

  lines.push(`## ${profile.elsewhere.heading}`);
  lines.push('');
  lines.push(profile.elsewhere.body);
  lines.push('');
  lines.push(`<sub>${profile.elsewhere.disclaimer}</sub>`);

  return lines.join('\n') + '\n';
}

export async function generateAll(rootDir = ROOT) {
  const config = YAML.parse(readFileSync(join(rootDir, 'observatory.yaml'), 'utf8'));
  const receipts = JSON.parse(readFileSync(join(rootDir, 'receipts.json'), 'utf8'));
  const assetsDir = join(rootDir, 'assets');

  const { sizes, warnings } = await buildAllSvgs(config, receipts, assetsDir);
  if (warnings.length) {
    throw new Error(`Build validation failed:\n${warnings.join('\n')}`);
  }

  const readme = renderReadme(config, receipts);
  writeFileSync(join(rootDir, 'README.md'), readme, 'utf8');

  return { sizes, readme };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { sizes } = await generateAll(ROOT);
  const max = sizes.reduce((acc, s) => (s.kb > acc.kb ? s : acc), { name: '', kb: 0 });
  console.log(`Generated ${sizes.length} SVGs (max ${max.name}: ${max.kb.toFixed(1)}KB) and README.md.`);
}
