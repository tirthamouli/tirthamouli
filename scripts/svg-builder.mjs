import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';
import { themes, verifyContrast } from './tokens.mjs';

// ---------- fonts: subset per SVG to the glyphs it uses, axes pinned ----------
const fontBuf = (p) => readFileSync(new URL(`../node_modules/${p}`, import.meta.url));
let FONT_SRC = null;
function getFontSrc() {
  if (!FONT_SRC) {
    FONT_SRC = {
      d: {
        family: 'GFraunces',
        style: 'normal',
        buf: fontBuf('@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2'),
        axes: { opsz: 72, SOFT: 90, WONK: 1, wght: 620 },
      },
      di: {
        family: 'GFraunces',
        style: 'italic',
        buf: fontBuf('@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2'),
        axes: { opsz: 24, SOFT: 90, WONK: 1, wght: { min: 400, max: 650, default: 450 } },
      },
      b: {
        family: 'GRecursive',
        style: 'normal',
        buf: fontBuf('@fontsource-variable/recursive/files/recursive-latin-full-normal.woff2'),
        axes: { MONO: 0, slnt: 0, CRSV: 0.5, CASL: { min: 0.35, max: 0.85, default: 0.45 }, wght: { min: 400, max: 600, default: 430 } },
      },
    };
  }
  return FONT_SRC;
}

const subsetCache = new Map();
async function fontFace(key, chars, casual) {
  const f = getFontSrc()[key];
  const id = `${key}:${casual}:${chars}`;
  const axes = key === 'b' && !casual ? { ...f.axes, CASL: 0.45 } : f.axes;
  if (!subsetCache.has(id)) {
    const sub = await subsetFont(f.buf, chars, { targetFormat: 'woff2', variationAxes: axes });
    subsetCache.set(id, sub.toString('base64'));
  }
  return `@font-face{font-family:'${f.family}';font-style:${f.style};font-weight:100 900;src:url(data:font/woff2;base64,${subsetCache.get(id)}) format('woff2')}`;
}

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

async function finalize(svg) {
  const chars = {};
  for (const m of svg.matchAll(/<text[^>]*class="(di|d|b)[ "][^>]*>([\s\S]*?)<\/text>/g)) {
    chars[m[1]] = (chars[m[1]] ?? ' ') + unesc(m[2].replace(/<[^>]+>/g, ''));
  }
  let css = '';
  for (const k of Object.keys(chars)) {
    css += await fontFace(k, [...new Set(chars[k])].sort().join(''), svg.includes("'CASL' 0.85"));
  }
  return svg.replace('/*FONTS*/', css);
}

const baseCss = (t) => `/*FONTS*/
.d{font-family:GFraunces,Georgia,serif;font-weight:620}
.di{font-family:GFraunces,Georgia,serif;font-style:italic}
.b{font-family:GRecursive,system-ui,sans-serif;font-variation-settings:'CASL' 0.45;font-feature-settings:'tnum' 1}
.ink{fill:${t.ink}}.muted{fill:${t.muted}}`;

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f1 = (n) => Math.round(n * 10) / 10;
const pt = (p) => `${f1(p[0])} ${f1(p[1])}`;

export function interpolate(str, vars = {}) {
  return String(str).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : match,
  );
}

function hashSeed(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return Math.abs(h) % 9000 + 500;
}

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(pts, closed = false) {
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${pt(P[1])}`;
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    d += ` C${pt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${pt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${pt(p2)}`;
  }
  return closed ? d + 'Z' : d;
}

const poly = (pts) => 'M' + pts.map(pt).join(' L') + 'Z';

const svgOpen = (w, h, t, extraCss, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><style>${baseCss(t)}${extraCss}</style>`;

// ---------- authentic astronomical star primitives (ZERO puffy 4-point AI sparkles) ----------
function diffractionStar(x, y, arm, color, op = 0.9) {
  return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(arm * 0.72)}" fill="${color}" fill-opacity="${f1(op * 0.16)}"/>` +
    `<path d="M${f1(x - arm)} ${f1(y)}H${f1(x + arm)}M${f1(x)} ${f1(y - arm)}V${f1(y + arm)}" stroke="${color}" stroke-opacity="${f1(op * 0.78)}" stroke-width="0.75" stroke-linecap="round"/>` +
    `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.75" fill="${color}" fill-opacity="${op}"/>`;
}

function starNode(t, mode, x, y, mag = 2, col) {
  const dark = mode === 'dark';
  const c = col ?? (dark ? t.star : t.constelCyan);
  if (mag === 1) {
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="5" fill="${c}" fill-opacity="${dark ? 0.22 : 0.14}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="2.7" fill="${dark ? t.star : c}" stroke="${c}" stroke-width="0.8"/>`;
  }
  if (mag === 2) {
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="3.4" fill="${c}" fill-opacity="${dark ? 0.18 : 0.14}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="1.8" fill="${dark ? t.star : c}"/>`;
  }
  return `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.25" fill="${dark ? t.star : c}" fill-opacity=".86"/>`;
}

function starField(t, mode, x0, y0, w, h, n, seed, opts = {}) {
  const r = rng(seed);
  const dark = mode === 'dark';
  const maxSpikes = opts.maxSpikes ?? 0;
  let spikes = 0;
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * w, y = y0 + r() * h, tier = r();
    if (opts.avoid && opts.avoid(x, y)) continue;
    if (tier < 0.68) {
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.55 + r() * 0.55)}" fill="${t.star}" fill-opacity="${f1(dark ? 0.22 + r() * 0.24 : 0.14 + r() * 0.15)}"/>`;
    } else if (tier < 0.94 || spikes >= maxSpikes) {
      const col = r() < 0.48 ? t.cyan : r() < 0.78 ? t.gold : t.star;
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.85 + r() * 0.65)}" fill="${col}" fill-opacity="${f1(dark ? 0.44 + r() * 0.34 : 0.28 + r() * 0.24)}"/>`;
    } else {
      spikes++;
      const col = r() < 0.55 ? t.gold : t.cyan;
      s += diffractionStar(x, y, 4.4 + r() * 1.6, col, f1(dark ? 0.85 : 0.7));
    }
  }
  return s;
}

function constellation(t, mode, pts, edges, opts = {}) {
  const dark = mode === 'dark';
  const lineCol = opts.color ?? t.cyan;
  const lineOp = opts.lineOp ?? 0.26;
  let s = '';
  for (const [a, b] of edges) {
    s += `<line x1="${f1(pts[a][0])}" y1="${f1(pts[a][1])}" x2="${f1(pts[b][0])}" y2="${f1(pts[b][1])}" stroke="${lineCol}" stroke-opacity="${lineOp}" stroke-width="0.85" stroke-dasharray="2.5 3.5"/>`;
  }
  for (const [x, y, major] of pts) {
    if (major === 'spike') {
      s += diffractionStar(x, y, 5.2, opts.majorColor ?? t.gold, dark ? 0.92 : 0.82);
    } else if (major) {
      s += starNode(t, mode, x, y, 1, opts.majorColor ?? t.gold);
    } else {
      s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.5" fill="${dark ? t.star : lineCol}" fill-opacity="${dark ? 0.82 : 0.68}"/>`;
    }
  }
  return s;
}

function chartGrid(t, x0, y0, w, h, step = 38) {
  let d = '';
  for (let x = x0 + step; x < x0 + w - 4; x += step) d += `M${f1(x)} ${y0}V${y0 + h}`;
  for (let y = y0 + step; y < y0 + h - 4; y += step) d += `M${x0} ${f1(y)}H${x0 + w}`;
  return `<path d="${d}" stroke="${t.grid}" stroke-opacity="${t.gridOp}" stroke-width="0.6" fill="none"/>`;
}

function soilDots(t, x0, y0, w, h, n, seed) {
  const r = rng(seed);
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<circle cx="${f1(x0 + r() * w)}" cy="${f1(y0 + r() * h)}" r="${f1(0.6 + r() * 1.25)}" fill="${t.soilDot}" fill-opacity="${f1(0.42 + r() * 0.42)}"/>`;
  }
  return s;
}

// ---------- Constellation Botanical Kit ----------
const PROF = {
  lance: (s) => Math.sin(Math.PI * s ** 0.62),
  ovate: (s) => Math.sin(Math.PI * s ** 0.8) ** 0.85,
  cot: (s) => Math.sin(Math.PI * s ** 0.7) ** 0.4 * (0.5 + 0.5 * s ** 0.6),
  round: (s) => Math.sin(Math.PI * s) ** 0.6,
};

function leafWashPath(len, w, shape = 'lance') {
  const prof = PROF[shape], R = [], L = [];
  for (let i = 1; i < 8; i++) {
    const s = i / 8, hw = w * prof(s);
    R.push([hw, -len * s]);
    L.push([-hw, -len * s]);
  }
  return smooth([[0, 0], ...R, [0, -len], ...L.reverse()], true);
}

function constelLeaf(t, mode, x, y, rot, len, w, o = {}) {
  const dark = mode === 'dark';
  const shape = o.shape ?? 'lance';
  const prof = PROF[shape];
  const lineCol = o.line ?? t.constelSage;
  const washCol = o.wash ?? t.sage;
  const washOp = o.washOp ?? (dark ? 0.16 : 0.14);
  const tipCol = o.tipCol ?? (dark ? t.star : t.constelSage);
  const sw = o.sw ?? (len > 24 ? 1.1 : 0.95);
  const compact = o.compact ?? (len <= 16);

  let g = `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)})">`;
  g += `<path d="${leafWashPath(len, w, shape)}" fill="${washCol}" fill-opacity="${washOp}"/>`;

  if (compact) {
    const midY = -len * 0.46, hw = w * prof(0.46);
    const pts = [[0, 0], [hw, midY], [0, -len], [-hw, midY]];
    g += `<path d="${poly(pts)} M0 0 L0 ${f1(-len)}" fill="none" stroke="${lineCol}" stroke-opacity="${dark ? 0.82 : 0.86}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    g += starNode(t, mode, hw, midY, 3, lineCol);
    g += starNode(t, mode, -hw, midY, 3, lineCol);
    g += starNode(t, mode, 0, -len, o.tipMag ?? 2, tipCol);
  } else {
    const s1 = 0.34, s2 = 0.68;
    const w1 = w * prof(s1), w2 = w * prof(s2);
    const pBase = [0, 0], pR1 = [w1, -len * s1], pR2 = [w2, -len * s2], pTip = [0, -len], pL2 = [-w2, -len * s2], pL1 = [-w1, -len * s1];
    const pMid = [0, -len * 0.5];
    const outline = poly([pBase, pR1, pR2, pTip, pL2, pL1]);
    if (dark) g += `<path d="${outline}" fill="none" stroke="${lineCol}" stroke-opacity="0.15" stroke-width="${f1(sw + 2.4)}" stroke-linejoin="round"/>`;
    g += `<path d="${outline}" fill="none" stroke="${lineCol}" stroke-opacity="${dark ? 0.88 : 0.9}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    g += `<path d="M0 0 L0 ${f1(-len)} M${pt(pL1)} L${pt(pMid)} L${pt(pR1)} M${pt(pL2)} L${pt(pMid)} L${pt(pR2)}" fill="none" stroke="${o.chordCol ?? t.constelCyan}" stroke-opacity="${dark ? 0.45 : 0.4}" stroke-width="0.7"/>`;
    g += starNode(t, mode, pR1[0], pR1[1], 2, lineCol);
    g += starNode(t, mode, pL1[0], pL1[1], 2, lineCol);
    g += starNode(t, mode, pR2[0], pR2[1], 3, lineCol);
    g += starNode(t, mode, pL2[0], pL2[1], 3, lineCol);
    g += starNode(t, mode, pMid[0], pMid[1], 3, t.constelCyan);
    g += starNode(t, mode, pTip[0], pTip[1], o.tipMag ?? 1, tipCol);
  }
  return g + '</g>';
}

function constelStem(t, mode, pts, o = {}) {
  const dark = mode === 'dark';
  const col = o.color ?? t.constelSage;
  const sw = o.w ?? 1.35;
  const d = o.straight ? 'M' + pts.map(pt).join(' L') : smooth(pts);
  let s = '';
  if (dark) s += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="0.16" stroke-width="${f1(sw + 2.8)}" stroke-linecap="round"/>`;
  s += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${dark ? 0.9 : 0.92}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (!o.noNodes) {
    const step = o.nodeStep ?? 1;
    for (let i = 0; i < pts.length; i += step) {
      const mag = (i === 0 || i === pts.length - 1) ? (o.endMag ?? 2) : (o.midMag ?? 3);
      s += starNode(t, mode, pts[i][0], pts[i][1], mag, col);
    }
  }
  return s;
}

// Mathematically TRUE 30-degree isometric 3D Rubik's cube (dx = side * cos(30 deg), dy = side * sin(30 deg), 1:1:1 edge ratio)
function isoCube(t, cx, cy, side, faces, opts = {}) {
  const dx = side * 0.8660254;
  const dy = side * 0.5;
  const F = {
    top:   { O: [cx, cy - 2 * dy], U: [dx, dy],  V: [-dx, dy] },
    left:  { O: [cx - dx, cy - dy], U: [dx, dy], V: [0, side] },
    right: { O: [cx, cy],           U: [dx, -dy], V: [0, side] },
  };
  let s = '';
  if (opts.shadow) {
    s += `<ellipse cx="${f1(cx)}" cy="${f1(cy + side + 11)}" rx="${f1(dx * 0.88)}" ry="${f1(dy * 0.36)}" fill="${t.shadowPlate}" fill-opacity="${opts.dark ? 0.42 : 0.18}"/>`;
  }
  for (const [k, { O, U, V }] of Object.entries(F)) {
    const P = (u, v) => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];
    s += `<path d="${poly([P(0, 0), P(1, 0), P(1, 1), P(0, 1)])}" fill="${t.cube}" stroke="${t.ink}" stroke-opacity="${f1(t.olOp * 0.72)}" stroke-width="1.05" stroke-linejoin="round"/>`;
    const g = 0.095, fc = faces[k];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const col = Array.isArray(fc) ? fc[i * 3 + j] : fc;
      s += `<path d="${poly([P((i + g) / 3, (j + g) / 3), P((i + 1 - g) / 3, (j + g) / 3), P((i + 1 - g) / 3, (j + 1 - g) / 3), P((i + g) / 3, (j + 1 - g) / 3)])}" fill="${col}" stroke="${col}" stroke-width="0.45" stroke-linejoin="round"/>`;
    }
    if (k !== 'top') s += `<path d="${poly([P(0, 0), P(1, 0), P(1, 1), P(0, 1)])}" fill="#000" fill-opacity="${k === 'left' ? 0.14 : 0.05}"/>`;
  }
  s += `<path d="M${f1(cx - dx)} ${f1(cy - dy)} L${f1(cx)} ${f1(cy)} L${f1(cx + dx)} ${f1(cy - dy)} M${f1(cx)} ${f1(cy)} V${f1(cy + side)}" fill="none" stroke="${t.star}" stroke-opacity="${opts.dark ? 0.34 : 0.48}" stroke-width="0.9" stroke-linejoin="round"/>`;
  return s;
}

// ---------- Bespoke Project Card Illustrations (382 x 228 generous canvas, NO fig. labels) ----------
const ART_W = 382, ART_H = 228;
const illos = {
  // 01 Turn20: ONE regal, mathematically true 30 deg isometric Rubik's cube over layered orbital rings + constellation vine
  cube(t, mode) {
    const dark = mode === 'dark';
    const cx = 196, cy = 104, side = 62;
    let s = '';
    s += `<g transform="translate(${cx} ${cy + 16}) rotate(-14)">`;
    s += `<ellipse cx="0" cy="0" rx="146" ry="44" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.26 : 0.34}" stroke-width="1" stroke-dasharray="4 4"/>`;
    s += `<ellipse cx="0" cy="0" rx="108" ry="33" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.4 : 0.46}" stroke-width="1.2"/>`;
    let ticks = '';
    for (let deg = 0; deg < 360; deg += 30) {
      const a = deg * Math.PI / 180;
      ticks += `M${f1(141 * Math.cos(a))} ${f1(42.5 * Math.sin(a))}L${f1(151 * Math.cos(a))} ${f1(45.5 * Math.sin(a))}`;
    }
    s += `<path d="${ticks}" stroke="${t.cyan}" stroke-opacity="${dark ? 0.38 : 0.46}" stroke-width="0.8"/>`;
    s += '</g>';

    s += `<path d="M56 82 Q118 22 196 34" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.48 : 0.58}" stroke-width="1.1" stroke-dasharray="3 3.5"/>`;
    s += `<path d="M332 62 Q276 18 206 34" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.46 : 0.54}" stroke-width="1.1" stroke-dasharray="2.5 3.5"/>`;
    s += starNode(t, mode, 56, 82, 2, t.cyan);
    s += starNode(t, mode, 332, 62, 2, t.gold);

    const vinePts = [[26, 204], [62, 198], [104, 194], [146, 195]];
    s += constelStem(t, mode, vinePts, { w: 1.2, endMag: 2, midMag: 2 });
    s += constelLeaf(t, mode, 62, 198, -32, 23, 8.2, { tipMag: 2, tipCol: t.gold });
    s += constelLeaf(t, mode, 104, 194, 44, 21, 7.4, { tipMag: 2, tipCol: t.constelCyan });
    s += constelLeaf(t, mode, 146, 195, -24, 16, 5.8, { compact: true, tipMag: 3 });

    const faces = {
      top:   [t.gold, t.gold, t.sticker, t.gold, t.gold, t.gold, t.cyan, t.gold, t.gold],
      left:  [t.cyan, t.cyan, t.cyan, t.cyan, t.cyan, t.gold, t.sage, t.cyan, t.cyan],
      right: [t.sage, t.sticker, t.sage, t.sage, t.sage, t.sage, t.sage, t.sage, t.cyan],
    };
    s += isoCube(t, cx, cy, side, faces, { shadow: true, dark });

    s += `<g transform="translate(${cx} ${cy + 16}) rotate(-14)"><path d="M-108 0 A108 33 0 0 0 108 0" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.68 : 0.74}" stroke-width="1.3"/></g>`;

    s += diffractionStar(314, 114, 4.8, t.gold, dark ? 0.88 : 0.78);
    s += starNode(t, mode, 74, 128, 2, t.cyan);
    s += starNode(t, mode, 294, 152, 3, t.cyan);
    return s;
  },

  // 02 Project Radish: Graceful globe-to-teardrop Moon Radish + organic lobed radish leaves + layered gold & cyan PCB traces
  radish(t, mode) {
    const dark = mode === 'dark';
    const sy = 107, X = 191;
    let s = '';
    s += `<path d="M${X - 102} ${sy} A102 102 0 0 1 ${X + 102} ${sy}" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.22 : 0.3}" stroke-width="0.95" stroke-dasharray="3 4"/>`;
    s += `<path d="M${X - 68} ${sy} A68 68 0 0 1 ${X + 68} ${sy}" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.2 : 0.28}" stroke-width="0.85"/>`;

    s += `<path d="M-180 ${sy} C20 ${sy - 4} 280 ${sy + 4} ${ART_W + 180} ${sy} V${ART_H + 40} H-180Z" fill="${t.soilMid}" fill-opacity="0.92"/>`;
    s += `<path d="M-180 ${sy + 44} C40 ${sy + 39} 260 ${sy + 48} ${ART_W + 180} ${sy + 42} V${ART_H + 40} H-180Z" fill="${t.soil}" fill-opacity="0.96"/>`;
    s += `<path d="M-180 ${sy + 86} C80 ${sy + 82} 280 ${sy + 89} ${ART_W + 180} ${sy + 84} V${ART_H + 40} H-180Z" fill="${t.soilDeep}" fill-opacity="0.95"/>`;
    s += soilDots(t, -120, sy + 6, ART_W + 240, ART_H - sy - 4, 40, 11);
    s += `<path d="M-180 ${sy} C20 ${sy - 4} 280 ${sy + 4} ${ART_W + 180} ${sy}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.5 : 0.85}" stroke-width="1.15" fill="none"/>`;

    s += `<g fill="none" stroke="${t.traceAlt}" stroke-opacity="${dark ? 0.3 : 0.36}" stroke-width="1.15" stroke-linejoin="round">`;
    s += `<path d="M${X - 24} ${sy + 38} L${X - 44} ${sy + 56} H64 L48 ${sy + 70} H-120"/>`;
    s += `<path d="M${X + 24} ${sy + 38} L${X + 46} ${sy + 58} H318 L334 ${sy + 72} H${ART_W + 120}"/>`;
    s += `<circle cx="64" cy="${sy + 56}" r="2.2" fill="${t.soil}"/><circle cx="318" cy="${sy + 58}" r="2.2" fill="${t.soil}"/>`;
    s += '</g>';

    const lobedRadishLeaf = (x, y, rot, len, back = false) => {
      const sw = back ? 0.9 : 1.15;
      const washOp = back ? (dark ? 0.1 : 0.09) : (dark ? 0.19 : 0.17);
      const col = back ? t.sage : t.constelSage;
      const w = len * 0.25;
      const d = `M0 0 C${f1(w * 0.12)} ${f1(-len * 0.16)} ${f1(w * 0.18)} ${f1(-len * 0.24)} ${f1(w * 0.56)} ${f1(-len * 0.26)} ` +
        `C${f1(w * 0.78)} ${f1(-len * 0.28)} ${f1(w * 0.72)} ${f1(-len * 0.42)} ${f1(w * 0.28)} ${f1(-len * 0.44)} ` +
        `C${f1(w * 0.96)} ${f1(-len * 0.49)} ${f1(w * 1.12)} ${f1(-len * 0.72)} ${f1(w * 0.76)} ${f1(-len * 0.87)} ` +
        `C${f1(w * 0.46)} ${f1(-len * 0.97)} ${f1(w * 0.18)} ${f1(-len)} 0 ${f1(-len)} ` +
        `C${f1(-w * 0.18)} ${f1(-len)} ${f1(-w * 0.46)} ${f1(-len * 0.97)} ${f1(-w * 0.76)} ${f1(-len * 0.87)} ` +
        `C${f1(-w * 1.12)} ${f1(-len * 0.72)} ${f1(-w * 0.96)} ${f1(-len * 0.49)} ${f1(-w * 0.28)} ${f1(-len * 0.44)} ` +
        `C${f1(-w * 0.72)} ${f1(-len * 0.42)} ${f1(-w * 0.78)} ${f1(-len * 0.28)} ${f1(-w * 0.56)} ${f1(-len * 0.26)} ` +
        `C${f1(-w * 0.18)} ${f1(-len * 0.24)} ${f1(-w * 0.12)} ${f1(-len * 0.16)} 0 0Z`;
      let g = `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${rot})">`;
      g += `<path d="${d}" fill="${t.sage}" fill-opacity="${washOp}"/>`;
      if (dark && !back) g += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="0.16" stroke-width="3.2"/>`;
      g += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${back ? 0.65 : 0.9}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      g += `<path d="M0 0 V${f1(-len * 0.94)} M0 ${f1(-len * 0.34)} L${f1(w * 0.55)} ${f1(-len * 0.35)} M0 ${f1(-len * 0.34)} L${f1(-w * 0.55)} ${f1(-len * 0.35)} M0 ${f1(-len * 0.62)} Q${f1(w * 0.42)} ${f1(-len * 0.65)} ${f1(w * 0.82)} ${f1(-len * 0.74)} M0 ${f1(-len * 0.62)} Q${f1(-w * 0.42)} ${f1(-len * 0.65)} ${f1(-w * 0.82)} ${f1(-len * 0.74)}" fill="none" stroke="${t.constelCyan}" stroke-opacity="${back ? 0.35 : 0.52}" stroke-width="0.72" stroke-linecap="round"/>`;
      g += starNode(t, mode, 0, -len * 0.34, 3, col);
      g += starNode(t, mode, 0, -len * 0.62, back ? 3 : 2, t.constelCyan);
      if (!back) {
        g += starNode(t, mode, w * 0.86, -len * 0.72, 3, col);
        g += starNode(t, mode, -w * 0.86, -len * 0.72, 3, col);
      }
      g += starNode(t, mode, 0, -len, back ? 2 : 1, back ? col : (dark ? t.star : col));
      return g + '</g>';
    };
    s += lobedRadishLeaf(X - 8, sy - 6, -54, 62, true) + lobedRadishLeaf(X + 9, sy - 6, 50, 58, true);
    s += lobedRadishLeaf(X - 3, sy - 7, -18, 76, false) + lobedRadishLeaf(X + 4, sy - 7, 17, 71, false);

    const topY = sy - 7;
    const botY = sy + 64;
    const bulbPath = `M${X} ${topY} ` +
      `C${X + 27} ${topY} ${X + 35} ${sy + 13} ${X + 31} ${sy + 30} ` +
      `C${X + 26} ${sy + 45} ${X + 10} ${sy + 52} ${X} ${botY} ` +
      `C${X - 10} ${sy + 52} ${X - 26} ${sy + 45} ${X - 31} ${sy + 30} ` +
      `C${X - 35} ${sy + 13} ${X - 27} ${topY} ${X} ${topY}Z`;

    s += `<ellipse cx="${X}" cy="${sy + 24}" rx="42" ry="38" fill="${t.cyan}" fill-opacity="${dark ? 0.14 : 0.1}"/>`;
    s += `<path d="${bulbPath}" fill="${t.moonWash}" fill-opacity="${dark ? 0.22 : 0.24}"/>`;
    s += `<path d="M${X - 4} ${topY + 4} C${X - 22} ${topY + 6} ${X - 29} ${sy + 18} ${X - 24} ${sy + 34} C${X - 20} ${sy + 20} ${X - 14} ${topY + 11} ${X - 4} ${topY + 4}Z" fill="${t.moonCore}" fill-opacity="${dark ? 0.26 : 0.6}"/>`;

    s += `<g fill="none" stroke="${t.constelCyan}" stroke-opacity="${dark ? 0.44 : 0.42}" stroke-width="0.75">`;
    s += `<path d="M${X} ${topY} V${botY}"/>`;
    s += `<path d="M${X} ${topY} C${X - 17} ${sy + 11} ${X - 17} ${sy + 42} ${X} ${botY}"/>`;
    s += `<path d="M${X} ${topY} C${X + 17} ${sy + 11} ${X + 17} ${sy + 42} ${X} ${botY}"/>`;
    s += `<path d="M${X - 31} ${sy + 17} Q${X} ${sy + 25} ${X + 31} ${sy + 17}"/>`;
    s += `<path d="M${X - 26} ${sy + 36} Q${X} ${sy + 44} ${X + 26} ${sy + 36}"/>`;
    s += '</g>';
    if (dark) s += `<path d="${bulbPath}" fill="none" stroke="${t.cyan}" stroke-opacity="0.2" stroke-width="3.8"/>`;
    s += `<path d="${bulbPath}" fill="none" stroke="${t.moonLine}" stroke-opacity="${dark ? 0.92 : 0.94}" stroke-width="1.35"/>`;

    for (const [x1, y1, x2, y2] of [[X - 31, sy + 26, X - 44, sy + 29], [X + 31, sy + 25, X + 44, sy + 27], [X - 22, sy + 42, X - 34, sy + 48], [X + 22, sy + 41, X + 34, sy + 47]]) {
      s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${t.constelCyan}" stroke-opacity="${dark ? 0.62 : 0.68}" stroke-width="0.8"/>`;
      s += starNode(t, mode, x2, y2, 3, t.constelCyan);
    }

    for (const [px, py, mag, col] of [
      [X, topY, 2, t.constelSage],
      [X - 31, sy + 17, 2, t.moonLine], [X + 31, sy + 17, 2, t.moonLine],
      [X - 15, sy + 21, 3, t.constelCyan], [X + 15, sy + 21, 3, t.constelCyan],
      [X - 26, sy + 36, 3, t.moonLine], [X + 26, sy + 36, 3, t.moonLine],
      [X, sy + 22, 1, dark ? t.star : t.gold],
      [X, sy + 40, 3, t.constelCyan],
      [X, botY, 2, t.moonLine],
    ]) s += starNode(t, mode, px, py, mag, col);

    const vx = X, vy = botY + 9;
    s += `<line x1="${X}" y1="${botY}" x2="${vx}" y2="${vy}" stroke="${t.moonLine}" stroke-width="1.4"/>`;
    s += `<path d="M${vx} ${vy} V${vy + 5} L${vx + 16} ${vy + 15} H342 M${vx} ${vy + 5} L${vx - 16} ${vy + 14} H40" stroke="${t.trace}" stroke-width="2" fill="none" stroke-linejoin="round"/>`;
    s += `<path d="M${vx} ${vy + 5} V${vy + 21} L${vx + 13} ${vy + 29} H292 M${vx} ${vy + 21} L${vx - 13} ${vy + 28} H90" stroke="${t.traceAlt}" stroke-width="1.6" fill="none" stroke-linejoin="round"/>`;
    s += `<circle cx="${vx}" cy="${vy}" r="4" fill="${t.soil}" stroke="${t.trace}" stroke-width="1.8"/>`;
    s += `<circle cx="${vx}" cy="${vy + 21}" r="3" fill="${t.soil}" stroke="${t.traceAlt}" stroke-width="1.4"/>`;
    for (const [px, py, col] of [[342, vy + 15, t.trace], [40, vy + 14, t.trace], [292, vy + 29, t.traceAlt], [90, vy + 28, t.traceAlt]]) {
      s += `<circle cx="${px}" cy="${py}" r="6.5" fill="${col}" fill-opacity="${dark ? 0.22 : 0.16}"/>`;
      s += `<circle cx="${px}" cy="${py}" r="3.2" fill="${col}"/>`;
    }
    s += diffractionStar(76, 36, 4.6, t.gold, dark ? 0.88 : 0.78);
    s += starNode(t, mode, 304, 42, 2, t.cyan);
    return s;
  },

  // 03 Lovage: Classical star-atlas constellation of a Bard playing a lute
  umbel(t, mode) {
    const dark = mode === 'dark';
    let s = '';

    s += `<circle cx="174" cy="118" r="88" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.16 : 0.24}" stroke-width="0.9" stroke-dasharray="4 5"/>`;
    s += `<path d="M52 198 Q174 209 298 196" fill="none" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.22 : 0.45}" stroke-width="0.85"/>`;

    const cloakWash = 'M158 76 C142 78 128 92 114 122 C102 148 92 172 86 194 C112 200 144 200 174 194 C180 172 184 148 184 124 C185 100 180 82 168 77 Z';
    s += `<path d="${cloakWash}" fill="${t.moonWash}" fill-opacity="${dark ? 0.12 : 0.15}"/>`;
    s += `<path d="M144 84 C132 112 122 152 116 196 C103 197 94 196 86 194 C92 172 102 148 114 122 C125 99 135 88 144 84 Z" fill="${t.cyan}" fill-opacity="${dark ? 0.09 : 0.11}"/>`;
    s += `<path d="M161 46 C171 48 175 56 173 65 C171 73 164 77 156 76 C149 75 144 68 145 59 C146 50 153 45 161 46 Z" fill="${t.moonWash}" fill-opacity="${dark ? 0.16 : 0.18}"/>`;
    s += `<path d="M147 55 C140 60 137 69 140 77 C144 76 148 73 150 69 Z" fill="${t.moonWash}" fill-opacity="${dark ? 0.13 : 0.15}"/>`;
    const capWash = 'M136 52 C142 36 164 33 176 44 L184 52 C173 50 156 50 139 55 Z';
    s += `<path d="${capWash}" fill="${t.sage}" fill-opacity="${dark ? 0.24 : 0.22}"/>`;
    const plumeWash = 'M142 46 C128 31 114 21 96 24 C109 29 122 38 137 49 Z';
    s += `<path d="${plumeWash}" fill="${t.sage}" fill-opacity="${dark ? 0.2 : 0.18}"/>`;

    s += `<g transform="translate(192 138) rotate(-26)">`;
    const luteBody = 'M-27 0 C-27 -18 -12 -23 6 -16 C18 -12 25 -7 29 -3 L29 3 C25 7 18 12 6 16 C-12 23 -27 18 -27 0 Z';
    s += `<path d="${luteBody}" fill="${t.gold}" fill-opacity="${dark ? 0.18 : 0.16}"/>`;
    if (dark) s += `<path d="${luteBody}" fill="none" stroke="${t.gold}" stroke-opacity="0.22" stroke-width="3.6"/>`;
    s += `<path d="${luteBody}" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.9 : 0.92}" stroke-width="1.3"/>`;
    s += `<circle cx="-4" cy="0" r="6.8" fill="${t.window}" fill-opacity="0.72" stroke="${t.gold}" stroke-opacity="0.85" stroke-width="1"/>`;
    s += `<circle cx="-4" cy="0" r="3.1" fill="none" stroke="${t.gold}" stroke-opacity="0.55" stroke-width="0.7"/>`;
    s += `<path d="M28 -2.4 L74 -1.6 L85 5.8 L83 9.2 L72 2.2 L28 2.4 Z" fill="${t.gold}" fill-opacity="${dark ? 0.16 : 0.16}" stroke="${t.gold}" stroke-opacity="${dark ? 0.88 : 0.92}" stroke-width="1.05" stroke-linejoin="round"/>`;
    s += `<path d="M-16 -2 L72 -0.9 M-16 0 L72 0 M-16 2 L72 0.9" stroke="${t.gold}" stroke-opacity="${dark ? 0.54 : 0.6}" stroke-width="0.6"/>`;
    s += `<line x1="-16" y1="-5.2" x2="-16" y2="5.2" stroke="${t.gold}" stroke-opacity="0.88" stroke-width="1.15"/>`;
    s += '</g>';

    const S = {
      plumeTip:  [97, 24],
      plumeMid:  [121, 30],
      capBack:   [139, 49],
      capCrown:  [158, 38],
      capPeak:   [182, 51],
      brow:      [165, 60],
      collar:    [156, 78],
      shL:       [138, 88],
      shR:       [176, 92],
      elbowL:    [140, 128],
      strum:     [188, 140],
      elbowR:    [212, 142],
      fret:      [237, 116],
      cloakMid:  [112, 138],
      hemL:      [89, 193],
      hemMid:    [134, 196],
      hemR:      [172, 193],
      luteBase:  [167, 150],
      pegTip:    [266, 108],
    };

    const capEdges = [[S.plumeTip, S.plumeMid], [S.plumeMid, S.capBack], [S.capBack, S.capCrown], [S.capCrown, S.capPeak], [S.capBack, S.capPeak]];
    s += `<path d="${capEdges.map(([a, b]) => `M${pt(a)}L${pt(b)}`).join('')}" fill="none" stroke="${t.constelSage}" stroke-opacity="${dark ? 0.86 : 0.9}" stroke-width="1.05" stroke-linejoin="round"/>`;

    const bodyEdges = [
      [S.capCrown, S.brow], [S.brow, S.collar],
      [S.collar, S.shL], [S.collar, S.shR],
      [S.shL, S.cloakMid], [S.cloakMid, S.hemL], [S.hemL, S.hemMid], [S.hemMid, S.hemR],
      [S.hemR, S.luteBase], [S.cloakMid, S.hemMid],
      [S.shL, S.elbowL], [S.elbowL, S.strum],
      [S.shR, S.elbowR], [S.elbowR, S.fret],
    ];
    if (dark) s += `<path d="${bodyEdges.map(([a, b]) => `M${pt(a)}L${pt(b)}`).join('')}" fill="none" stroke="${t.cyan}" stroke-opacity="0.16" stroke-width="3.2" stroke-linecap="round"/>`;
    s += `<path d="${bodyEdges.map(([a, b]) => `M${pt(a)}L${pt(b)}`).join('')}" fill="none" stroke="${t.moonLine}" stroke-opacity="${dark ? 0.85 : 0.88}" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"/>`;

    s += `<path d="M208 112 C234 76 274 92 308 62 C324 48 338 42 350 40" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.68 : 0.74}" stroke-width="1.2" stroke-dasharray="3.5 3.5" stroke-linecap="round"/>`;
    s += `<path d="M222 124 C252 94 288 106 322 80 C334 70 344 64 352 62" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.26 : 0.34}" stroke-width="0.85" stroke-dasharray="2 4" stroke-linecap="round"/>`;
    s += starNode(t, mode, 246, 84, 3, t.gold);
    s += starNode(t, mode, 286, 78, 2, t.cyan);
    s += starNode(t, mode, 320, 52, 3, t.gold);
    s += diffractionStar(350, 40, 5.2, t.gold, dark ? 0.94 : 0.84);

    s += starNode(t, mode, S.strum[0], S.strum[1], 1, t.gold);
    s += starNode(t, mode, S.collar[0], S.collar[1], 1, dark ? t.star : t.moonLine);
    for (const [p, col] of [
      [S.plumeTip, t.constelSage], [S.capCrown, t.constelSage],
      [S.brow, t.moonLine], [S.shL, t.moonLine], [S.shR, t.moonLine],
      [S.fret, t.gold], [S.pegTip, t.gold], [S.luteBase, t.gold],
      [S.hemL, t.constelCyan], [S.hemR, t.constelCyan],
    ]) s += starNode(t, mode, p[0], p[1], 2, col);
    for (const [p, col] of [
      [S.plumeMid, t.constelSage], [S.capBack, t.constelSage], [S.capPeak, t.constelSage],
      [S.elbowL, t.moonLine], [S.elbowR, t.moonLine], [S.cloakMid, t.constelCyan], [S.hemMid, t.constelCyan],
    ]) s += starNode(t, mode, p[0], p[1], 3, col);

    return s;
  },

  // 04 Agent Skills: Bespoke Astral Astrolabe / Modular Harness Constellation
  graft(t, mode) {
    const dark = mode === 'dark';
    const cx = 191, cy = 108, gy = 204;
    let s = '';

    s += `<rect x="-160" y="${gy}" width="${ART_W + 320}" height="${ART_H - gy + 30}" fill="${t.soilMid}" fill-opacity="${dark ? 0.55 : 0.45}"/>`;
    s += `<line x1="-160" y1="${gy}" x2="${ART_W + 160}" y2="${gy}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.45 : 0.8}" stroke-width="1"/>`;
    s += `<path d="M${cx - 8} ${gy} L${cx - 24} ${gy + 12} H106 M${cx} ${gy} V${gy + 16} M${cx + 8} ${gy} L${cx + 24} ${gy + 12} H276" stroke="${t.traceAlt}" stroke-opacity="${dark ? 0.68 : 0.76}" stroke-width="1.4" fill="none" stroke-linejoin="round"/>`;
    s += `<circle cx="106" cy="${gy + 12}" r="2.6" fill="${t.traceAlt}"/><circle cx="276" cy="${gy + 12}" r="2.6" fill="${t.traceAlt}"/><circle cx="${cx}" cy="${gy + 16}" r="2.6" fill="${t.gold}"/>`;

    s += constelStem(t, mode, [[cx, gy], [cx, 184], [cx, cy + 56]], { w: 1.5, endMag: 2, midMag: 2 });
    s += constelLeaf(t, mode, cx - 2, 187, -54, 21, 7.2, { compact: true, tipMag: 2 });
    s += constelLeaf(t, mode, cx + 2, 181, 54, 19, 6.6, { compact: true, tipMag: 2 });
    s += `<rect x="${cx - 7.5}" y="${cy + 53.5}" width="15" height="5" rx="1.8" fill="${t.gold}" stroke="${t.ink}" stroke-opacity="${f1(t.olOp * 0.65)}" stroke-width="0.7"/>`;

    s += `<circle cx="${cx}" cy="${cy}" r="82" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.2 : 0.28}" stroke-width="0.9" stroke-dasharray="4 4"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="56" fill="${t.paper}" fill-opacity="${dark ? 0.22 : 0.35}" stroke="${t.cyan}" stroke-opacity="${dark ? 0.45 : 0.56}" stroke-width="1.1"/>`;
    let ticks = '';
    for (let deg = 0; deg < 360; deg += 15) {
      const a = deg * Math.PI / 180, r0 = deg % 45 === 0 ? 50 : 52.5;
      ticks += `M${f1(cx + r0 * Math.cos(a))} ${f1(cy + r0 * Math.sin(a))}L${f1(cx + 56 * Math.cos(a))} ${f1(cy + 56 * Math.sin(a))}`;
    }
    s += `<path d="${ticks}" stroke="${t.cyan}" stroke-opacity="${dark ? 0.45 : 0.55}" stroke-width="0.8"/>`;
    s += `<circle cx="${cx + 4}" cy="${cy - 3}" r="36" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.6 : 0.68}" stroke-width="1.2"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="24" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.35 : 0.45}" stroke-width="0.85" stroke-dasharray="2.5 3"/>`;
    s += `<path d="M${cx - 64} ${cy} H${cx + 64} M${cx} ${cy - 64} V${cy + 64}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.28 : 0.45}" stroke-width="0.75"/>`;

    const mods = [
      { id: 'spec',   pos: [74, 58],   arm: [[cx - 20, cy - 12], [134, 72], [74, 58]],    band: [134, 72, 16],  ring: t.cyan },
      { id: 'lock',   pos: [94, 158],  arm: [[cx - 22, cy + 12], [142, 140], [94, 158]],  band: [142, 140, -22], ring: t.constelSage },
      { id: 'review', pos: [306, 56],  arm: [[cx + 20, cy - 14], [248, 70], [306, 56]],   band: [248, 70, -14], ring: t.gold },
      { id: 'eval',   pos: [292, 156], arm: [[cx + 22, cy + 12], [242, 138], [292, 156]], band: [242, 138, 22], ring: t.gold },
    ];
    s += `<path d="M74 58 Q191 10 306 56 M74 58 Q46 112 94 158 M306 56 Q336 108 292 156" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.28 : 0.36}" stroke-width="0.95" stroke-dasharray="3 4"/>`;

    for (const m of mods) {
      const d = smooth(m.arm);
      s += `<path d="${d}" fill="none" stroke="${m.ring}" stroke-opacity="${dark ? 0.72 : 0.8}" stroke-width="1.35" stroke-linecap="round"/>`;
      s += `<rect x="-4.8" y="-2.2" width="9.6" height="4.4" rx="1.4" fill="${t.gold}" stroke="${t.ink}" stroke-opacity="${f1(t.olOp * 0.65)}" stroke-width="0.65" transform="translate(${m.band[0]} ${m.band[1]}) rotate(${m.band[2]})"/>`;
      const [mx, my] = m.pos;
      s += `<circle cx="${mx}" cy="${my}" r="25" fill="${m.ring}" fill-opacity="${dark ? 0.12 : 0.09}"/>`;
      s += `<circle cx="${mx}" cy="${my}" r="19" fill="${t.window}" stroke="${m.ring}" stroke-opacity="${dark ? 0.88 : 0.92}" stroke-width="1.25"/>`;
      s += `<circle cx="${mx}" cy="${my}" r="15.5" fill="none" stroke="${m.ring}" stroke-opacity="${dark ? 0.28 : 0.32}" stroke-width="0.7"/>`;

      if (m.id === 'spec') {
        s += `<path d="M${mx - 6.5} ${my - 8.5} H${mx + 2.5} L${mx + 6.5} ${my - 4.5} V${my + 8.5} H${mx - 6.5}Z M${mx + 2.5} ${my - 8.5} V${my - 4.5} H${mx + 6.5}" fill="${t.cyan}" fill-opacity="${dark ? 0.14 : 0.12}" stroke="${t.cyan}" stroke-width="1.15" stroke-linejoin="round"/>`;
        s += `<path d="M${mx - 3.5} ${my - 1.5} H${mx + 3.5} M${mx - 3.5} ${my + 2} H${mx + 3.5} M${mx - 3.5} ${my + 5.5} H${mx + 1}" stroke="${t.gold}" stroke-width="1.1" stroke-linecap="round"/>`;
      } else if (m.id === 'lock') {
        s += `<path d="M${mx - 4} ${my - 1.5} V${my - 5} A4 4 0 0 1 ${mx + 4} ${my - 5} V${my - 1.5}" fill="none" stroke="${t.constelSage}" stroke-width="1.35" stroke-linecap="round"/>`;
        s += `<rect x="${mx - 6.5}" y="${my - 1.5}" width="13" height="9.5" rx="2" fill="${t.sage}" fill-opacity="${dark ? 0.2 : 0.16}" stroke="${t.constelSage}" stroke-width="1.2"/>`;
        s += `<circle cx="${mx}" cy="${my + 3.2}" r="1.4" fill="${t.gold}"/>`;
      } else if (m.id === 'review') {
        s += `<path d="M${mx - 2} ${my - 8.5} A8.5 8.5 0 0 0 ${mx - 2} ${my + 8.5}" fill="none" stroke="${t.cyan}" stroke-width="1.8" stroke-linecap="round"/>`;
        s += `<path d="M${mx + 2} ${my - 8.5} A8.5 8.5 0 0 1 ${mx + 2} ${my + 8.5}" fill="none" stroke="${t.gold}" stroke-width="1.8" stroke-linecap="round"/>`;
        s += `<path d="M${mx - 5} ${my} H${mx + 5}" stroke="${t.ink}" stroke-opacity="0.5" stroke-width="0.95" stroke-dasharray="1.5 2"/>`;
        s += `<circle cx="${mx - 6.5}" cy="${my}" r="2" fill="${t.cyan}"/><circle cx="${mx + 6.5}" cy="${my}" r="2" fill="${t.gold}"/>`;
      } else {
        s += `<line x1="${mx - 9}" y1="${my + 1}" x2="${mx + 9}" y2="${my + 1}" stroke="${t.cyan}" stroke-opacity="0.65" stroke-width="0.9" stroke-dasharray="2 2"/>`;
        s += `<path d="M${mx - 6} ${my + 6.5} V${my - 1.5} M${mx - 1.5} ${my + 6.5} V${my - 5.5} M${mx + 3} ${my + 6.5} V${my - 3.5} M${mx + 7} ${my + 6.5} V${my - 7}" stroke="${t.gold}" stroke-width="2" stroke-linecap="round"/>`;
        s += `<circle cx="${mx + 7}" cy="${my - 7}" r="1.8" fill="${t.constelSage}"/>`;
      }
    }

    s += `<circle cx="${cx}" cy="${cy}" r="12" fill="${t.window}" stroke="${t.gold}" stroke-width="1.5"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${t.cyan}" fill-opacity="${dark ? 0.25 : 0.2}" stroke="${t.cyan}" stroke-width="1"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="2.3" fill="${t.gold}"/>`;
    return s;
  },

  // Default fallback illustration for future projects added to observatory.yaml
  default(t, mode) {
    const dark = mode === 'dark';
    const cx = 191, cy = 114;
    let s = '';
    s += `<circle cx="${cx}" cy="${cy}" r="78" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.22 : 0.3}" stroke-width="0.95" stroke-dasharray="4 5"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="48" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.42 : 0.48}" stroke-width="1.15"/>`;
    s += `<path d="M${cx - 94} ${cy} H${cx + 94} M${cx} ${cy - 86} V${cy + 86}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.24 : 0.42}" stroke-width="0.8"/>`;

    const pts = [
      [cx, cy - 58, 'spike'],
      [cx + 68, cy - 22, false],
      [cx + 46, cy + 44, true],
      [cx - 12, cy + 62, false],
      [cx - 64, cy + 26, true],
      [cx - 52, cy - 34, false],
      [cx, cy, true],
    ];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [2, 6], [4, 6]];
    s += constellation(t, mode, pts, edges, { color: t.moonLine, lineOp: dark ? 0.62 : 0.68, majorColor: t.gold });

    s += constelStem(t, mode, [[44, 198], [84, 192], [124, 190]], { w: 1.15, endMag: 2, midMag: 3 });
    s += constelLeaf(t, mode, 84, 192, -32, 20, 6.8, { compact: true, tipMag: 2 });
    s += constelLeaf(t, mode, 114, 191, 36, 16, 5.5, { compact: true, tipMag: 3 });
    return s;
  },
};

// ---------- Observatory Spec Cards ----------
const CARD_LAYOUTS = {
  desktop: {
    W: 430, pad: 22, rx: 16, winY: 20, winH: 228,
    name: 27, desc: 13.8, descLead: 20, key: 12.2, val: 12.8, noteLead: 21, keyW: 108, pill: 12,
    gapAfterWin: 34, gapAfterName: 24, gapBeforeDiv: 14, gapAfterDiv: 22, botPad: 20,
  },
  mobile: {
    W: 360, pad: 16, rx: 14, winY: 14, winH: 136,
    name: 21, desc: 12, descLead: 16.5, key: 12, val: 12, noteLead: 17.5, keyW: 112, pill: 12,
    gapAfterWin: 26, gapAfterName: 19, gapBeforeDiv: 10, gapAfterDiv: 17, botPad: 14,
  },
};

const DEFAULT_HALO_COLOR = { turn20: 'gold', radish: 'cyan', lovage: 'cyan', skills: 'sage' };
const DEFAULT_SEED_MAP = { turn20: 101, radish: 202, lovage: 303, skills: 404 };

function normalizeProject(raw, receipts) {
  const vars = {
    ...(raw.receipt?.baseline ?? {}),
    ...(receipts?.projects?.[raw.id] ?? {}),
  };
  const visibility = raw.visibility ?? 'private';
  const status = raw.status ?? 'active';
  const badge = raw.badge ?? `${visibility.charAt(0).toUpperCase()}${visibility.slice(1)}, ${status}`;
  const notes = (raw.specs ?? raw.notes ?? []).map(([k, v]) => [k, interpolate(v, vars)]);
  const desc = (raw.desc ?? []).map((line) => interpolate(line, vars));
  return {
    ...raw,
    visibility,
    status,
    badge,
    desc,
    notes,
    illo: raw.illustration ?? raw.illo ?? 'default',
    haloColor: raw.haloColor ?? DEFAULT_HALO_COLOR[raw.id] ?? 'cyan',
  };
}

function normalizePipeline(pipeline) {
  return pipeline.map((stage) =>
    Array.isArray(stage) ? stage : [stage.title, stage.line1, stage.line2],
  );
}

function cardDefs(t, mode, idPrefix, haloColor) {
  const dark = mode === 'dark';
  return `<linearGradient id="${idPrefix}-plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.paper}"/><stop offset="1" stop-color="${t.paperBot}"/></linearGradient>
<linearGradient id="${idPrefix}-win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.windowTop}"/><stop offset="1" stop-color="${t.windowBot}"/></linearGradient>
<radialGradient id="${idPrefix}-halo" cx="0.5" cy="0.48" r="0.54"><stop offset="0" stop-color="${haloColor}" stop-opacity="${dark ? 0.2 : 0.14}"/><stop offset="0.6" stop-color="${t.cyan}" stop-opacity="${dark ? 0.06 : 0.04}"/><stop offset="1" stop-color="${haloColor}" stop-opacity="0"/></radialGradient>`;
}

function packetBody(t, p, L, mode) {
  const W = L.W, pad = L.pad, ww = W - pad * 2, uid = `${p.id}-${W}`;
  const dark = mode === 'dark';
  const nameY = L.winY + L.winH + L.gapAfterWin;
  const descY = nameY + L.gapAfterName;
  const divY = descY + L.descLead * Math.max(0, p.desc.length - 1) + L.gapBeforeDiv;
  const noteY = divY + L.gapAfterDiv;
  const H = Math.ceil(noteY + L.noteLead * Math.max(0, p.notes.length - 1) + L.botPad);
  const haloCol = t[p.haloColor] ?? t.cyan;
  const drawIllo = illos[p.illo] ?? illos.default;

  const defs = cardDefs(t, mode, uid, haloCol);
  let s = '';

  s += `<clipPath id="clip-${uid}"><rect x="0" y="0" width="${W}" height="${H}" rx="${L.rx}"/></clipPath>`;
  s += `<g clip-path="url(#clip-${uid})">`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#${uid}-plate)"/>`;
  s += `<line x1="${L.rx}" y1="1.2" x2="${W - L.rx}" y2="1.2" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.55 : 0.9}" stroke-width="1"/>`;

  const sc = Math.min(ww / ART_W, L.winH / ART_H);
  const ax = pad + (ww - ART_W * sc) / 2;
  const ay = L.winY + (L.winH - ART_H * sc) / 2;
  const seed = DEFAULT_SEED_MAP[p.id] ?? hashSeed(p.id);

  s += `<g><rect id="win-${uid}" x="${pad}" y="${L.winY}" width="${ww}" height="${L.winH}" rx="10" fill="url(#${uid}-win)"/>`;
  s += `<clipPath id="w-${uid}"><rect x="${pad}" y="${L.winY}" width="${ww}" height="${L.winH}" rx="10"/></clipPath>`;
  s += `<g clip-path="url(#w-${uid})">`;
  s += chartGrid(t, pad, L.winY, ww, L.winH, L.W > 380 ? 38 : 30);
  s += starField(t, mode, pad + 6, L.winY + 6, ww - 12, p.illo === 'radish' ? L.winH * 0.44 : L.winH - 12, L.W > 380 ? 18 : 14, seed, { maxSpikes: 0 });
  s += `<rect x="${pad}" y="${L.winY}" width="${ww}" height="${L.winH}" fill="url(#${uid}-halo)"/>`;
  s += `<g transform="translate(${f1(ax)} ${f1(ay)}) scale(${f1(sc * 1000) / 1000})">${drawIllo(t, mode)}</g>`;
  s += `<line x1="${pad + 8}" y1="${L.winY + 1}" x2="${pad + ww - 8}" y2="${L.winY + 1}" stroke="${t.shadowPlate}" stroke-opacity="${dark ? 0.72 : 0.48}" stroke-width="1.5"/>`;
  s += `<line x1="${pad + 8}" y1="${L.winY + L.winH - 0.8}" x2="${pad + ww - 8}" y2="${L.winY + L.winH - 0.8}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.25 : 0.82}" stroke-width="1"/>`;
  s += `</g>`;
  s += `<rect x="${pad + 0.5}" y="${L.winY + 0.5}" width="${ww - 1}" height="${L.winH - 1}" rx="9.5" fill="none" stroke="${t.line}" stroke-width="1"/>`;
  s += `</g>`;

  s += `<rect id="content-${uid}" x="${pad - 3}" y="${L.winY}" width="${ww + 6}" height="${H - L.winY - 6}" fill="none"/>`;

  s += `<text x="${pad}" y="${nameY}" class="d ink" font-size="${L.name}" data-in="content-${uid}">${esc(p.name)}</text>`;
  const pub = p.visibility === 'public';
  const pillInk = pub ? t.sageInk : t.cyanInk;
  const pillBg = pub ? t.sageBg : t.cyanBg;
  const pillBorder = pub ? t.sage : t.cyan;
  const pw = Math.round(p.badge.length * L.pill * 0.56 + 22), ph = 24;
  const px = W - pad - pw, py = nameY - L.name * 0.34 - ph / 2;
  s += `<g transform="translate(${f1(px)} ${f1(py)})">`;
  s += `<rect id="chip-${uid}" width="${pw}" height="${ph}" rx="${ph / 2}" fill="${pillBg}" stroke="${pillBorder}" stroke-opacity="${dark ? 0.5 : 0.42}" stroke-width="1"/>`;
  s += `<text x="${f1(pw / 2)}" y="${f1(ph / 2 + 4.1)}" class="b" font-size="${L.pill}" font-weight="500" fill="${pillInk}" text-anchor="middle" data-in="chip-${uid}">${esc(p.badge)}</text></g>`;

  s += p.desc.map((l, i) => `<text x="${pad}" y="${f1(descY + i * L.descLead)}" class="b muted" font-size="${L.desc}" font-weight="430" data-in="content-${uid}">${esc(l)}</text>`).join('');
  s += `<line x1="${pad}" y1="${f1(divY)}" x2="${W - pad}" y2="${f1(divY)}" stroke="${t.line}" stroke-width="1"/>`;
  s += p.notes.map(([k, v], i) => {
    const ry = f1(noteY + i * L.noteLead);
    return `<text x="${pad}" y="${ry}" class="b muted" font-size="${L.key}" font-weight="430">${esc(k)}</text><text x="${pad + L.keyW}" y="${ry}" class="b ink" font-size="${L.val}" font-weight="520" data-in="content-${uid}">${esc(v)}</text>`;
  }).join('');

  s += `</g><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${L.rx - 0.5}" fill="none" stroke="${t.line}" stroke-width="1"/>`;
  return { s, defs, H };
}

const packetLabel = (p) => `${p.name} (${p.badge}). ${p.desc.join(' ')} ${p.notes.map((n) => n.join(': ')).join('. ')}.`;

function packet(t, p, mode) {
  const { s, defs, H } = packetBody(t, p, CARD_LAYOUTS.desktop, mode);
  return svgOpen(CARD_LAYOUTS.desktop.W, H, t, '', packetLabel(p)) + `<defs>${defs}</defs>` + s + '</svg>';
}

function beds(t, mode, projects) {
  const gap = 20, W = 880, cardW = CARD_LAYOUTS.desktop.W;
  const bodies = projects.map((p) => packetBody(t, p, CARD_LAYOUTS.desktop, mode));
  const rowH = bodies.length ? Math.max(...bodies.map((b) => b.H)) : 400;
  const rows = Math.max(1, Math.ceil(projects.length / 2));
  const defs = bodies.map((b) => b.defs).join('');
  let s = '';
  bodies.forEach((b, i) => {
    s += `<g transform="translate(${(i % 2) * (cardW + gap)} ${Math.floor(i / 2) * (rowH + gap)})">${b.s}</g>`;
  });
  const H = rowH * rows + gap * (rows - 1);
  return svgOpen(W, H, t, '', 'Selected projects: ' + projects.map(packetLabel).join(' ')) + `<defs>${defs}</defs>` + s + '</svg>';
}

function bedsMobile(t, mode, projects) {
  const gap = 14;
  let y = 0, s = '', defs = '';
  for (const p of projects) {
    const b = packetBody(t, p, CARD_LAYOUTS.mobile, mode);
    defs += b.defs;
    s += `<g transform="translate(0 ${y})">${b.s}</g>`;
    y += b.H + gap;
  }
  const H = Math.max(1, y - gap);
  return svgOpen(360, H, t, '', 'Selected projects: ' + projects.map(packetLabel).join(' ')) + `<defs>${defs}</defs>` + s + '</svg>';
}

// ---------- Hero: Night Observatory / Glasshouse under the Stars ----------
function heroLayout(profile) {
  return {
    desktop: {
      W: 880, H: 320, soilY: 238, cx: 734, k: 0.98, R: 174, outerGap: 14, rx: 18,
      name: [38, 114, 52],
      tag: [[40, 158, 16.8, profile.tagline]],
      sub: [[40, 189, 13.2, profile.sub]],
      coords: [56, 293, 13],
      traces: 0.92,
    },
    mobile: {
      W: 360, H: 340, soilY: 268, cx: 236, k: 0.66, R: 104, outerGap: 12, rx: 14,
      name: [20, 44, 29],
      tag: [[21, 70, 13.8, profile.taglineMobile[0]], [21, 88, 13.8, profile.taglineMobile[1]]],
      sub: [[21, 110, 12, profile.subMobile[0]], [21, 126, 12, profile.subMobile[1]]],
      coords: [36, 324, 12],
      traces: 0.56,
    },
  };
}

function hero(t, mode, V, profile) {
  const { W, H, soilY, cx, k, R, rx } = V;
  const dark = mode === 'dark';
  const css = `
.trace{animation:draw 1.8s cubic-bezier(.3,.6,.2,1) .4s both}
.trace2{animation:draw 2.0s cubic-bezier(.3,.6,.2,1) .65s both}
.sprout{transform-box:fill-box;transform-origin:50% 100%;animation:grow 1.3s cubic-bezier(.2,.8,.2,1) .15s both}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes grow{from{transform:scale(.22)}to{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.trace,.trace2,.sprout{animation:none}}`;

  let s = svgOpen(W, H, t, css, `${profile.name}. ${profile.tagline} ${profile.sub} ${profile.coords}.`);
  s += `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.bgTop}"/><stop offset="0.65" stop-color="${t.bg}"/><stop offset="1" stop-color="${t.bgBot}"/></linearGradient>
<radialGradient id="nebula" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${soilY - 76 * k}" r="${R * 1.45}"><stop offset="0" stop-color="${t.cyan}" stop-opacity="${dark ? 0.22 : 0.16}"/><stop offset="0.48" stop-color="${t.gold}" stop-opacity="${dark ? 0.08 : 0.09}"/><stop offset="1" stop-color="${t.bg}" stop-opacity="0"/></radialGradient>
<radialGradient id="coreHalo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${t.sage}" stop-opacity="${dark ? 0.26 : 0.16}"/><stop offset="0.55" stop-color="${t.cyan}" stop-opacity="${dark ? 0.1 : 0.06}"/><stop offset="1" stop-color="${t.sage}" stop-opacity="0"/></radialGradient>
<radialGradient id="domeGlass" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${soilY - R * 0.2}" r="${R}"><stop offset="0" stop-color="${t.cyan}" stop-opacity="${dark ? 0.08 : 0.12}"/><stop offset="0.75" stop-color="${t.glass}" stop-opacity="${dark ? 0.03 : 0.06}"/><stop offset="1" stop-color="${t.glass}" stop-opacity="0"/></radialGradient>
<clipPath id="card"><rect width="${W}" height="${H}" rx="${rx}"/></clipPath>
</defs><g clip-path="url(#card)">`;

  s += `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  s += `<rect width="${W}" height="${soilY}" fill="url(#nebula)"/>`;
  const step = W > 400 ? 64 : 48;
  let gd = '';
  for (let x = step; x < W; x += step) gd += `M${x} 0V${soilY}`;
  for (let y = step; y < soilY; y += step) gd += `M0 ${y}H${W}`;
  s += `<path d="${gd}" stroke="${t.grid}" stroke-opacity="${dark ? 0.16 : 0.28}" stroke-width="0.6" fill="none"/>`;

  s += starField(t, mode, 12, 10, W - 24, soilY - 20, W > 400 ? 64 : 30, 77, {
    maxSpikes: 0,
    avoid: W > 400 ? (x, y) => x > 32 && x < 520 && y > 68 && y < 204 : (x, y) => x < 340 && y < 142,
  });
  if (W > 400) {
    s += `<path d="M-40 24 Q340 -10 880 128" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.16 : 0.22}" stroke-width="1" stroke-dasharray="4 6"/>`;
    s += constellation(t, mode,
      [[542, 46, 'spike'], [596, 28, false], [656, 52, false], [748, 32, true], [818, 56, false], [846, 114, true], [790, 124, false]],
      [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
      { color: t.cyan, majorColor: t.gold },
    );
    s += constellation(t, mode,
      [[48, 34, false], [104, 24, 'spike'], [164, 42, false], [230, 28, false]],
      [[0, 1], [1, 2], [2, 3]],
      { color: t.cyan, lineOp: dark ? 0.22 : 0.2 },
    );
  } else {
    s += constellation(t, mode,
      [[136, 178, 'spike'], [186, 160, false], [286, 164, true], [332, 194, false]],
      [[0, 1], [1, 2], [2, 3]],
      { color: t.cyan, majorColor: t.gold },
    );
  }

  if (W > 400) {
    s += `<path d="M0 ${soilY} L0 ${soilY - 14} C95 ${soilY - 26} 180 ${soilY - 12} 280 ${soilY - 22} C380 ${soilY - 32} 470 ${soilY - 14} 570 ${soilY - 28} C665 ${soilY - 40} 770 ${soilY - 20} 880 ${soilY - 30} V${soilY}Z" fill="${t.ridgeFar}" fill-opacity="${dark ? 0.65 : 0.55}"/>`;
    s += `<path d="M0 ${soilY} L0 ${soilY - 6} C140 ${soilY - 15} 260 ${soilY - 6} 410 ${soilY - 14} C540 ${soilY - 21} 680 ${soilY - 8} 880 ${soilY - 16} V${soilY}Z" fill="${t.ridgeNear}" fill-opacity="${dark ? 0.8 : 0.65}"/>`;
  } else {
    s += `<path d="M0 ${soilY} L0 ${soilY - 12} C90 ${soilY - 22} 180 ${soilY - 10} 260 ${soilY - 22} C310 ${soilY - 28} 340 ${soilY - 18} 360 ${soilY - 20} V${soilY}Z" fill="${t.ridgeFar}" fill-opacity="${dark ? 0.65 : 0.55}"/>`;
  }

  const outerR = f1(R + V.outerGap);
  s += `<path d="M${f1(cx - outerR)} ${soilY} A${outerR} ${outerR} 0 0 1 ${f1(cx + outerR)} ${soilY}" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.24 : 0.3}" stroke-width="0.9" stroke-dasharray="3 5"/>`;
  let dticks = '';
  for (let a = 15; a < 180; a += 15) {
    const rad = (Math.PI * a) / 180;
    dticks += `M${f1(cx - (outerR - 3) * Math.cos(rad))} ${f1(soilY - (outerR - 3) * Math.sin(rad))}L${f1(cx - (outerR + 3) * Math.cos(rad))} ${f1(soilY - (outerR + 3) * Math.sin(rad))}`;
  }
  s += `<path d="${dticks}" stroke="${t.cyan}" stroke-opacity="${dark ? 0.35 : 0.42}" stroke-width="0.8"/>`;
  s += `<path d="M${f1(cx - R)} ${soilY} A${f1(R)} ${f1(R)} 0 0 1 ${f1(cx + R)} ${soilY}Z" fill="url(#domeGlass)"/>`;
  s += `<path d="M${f1(cx - R + 2)} ${soilY} A${f1(R - 2)} ${f1(R - 2)} 0 0 1 ${f1(cx + R - 2)} ${soilY}" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.28 : 0.35}" stroke-width="1.4"/>`;
  let backRibs = '', frontRibs = '';
  for (let a = 15; a < 180; a += 15) {
    const rad = (Math.PI * a) / 180;
    const x2 = f1(cx - R * Math.cos(rad)), y2 = f1(soilY - R * Math.sin(rad));
    if (a % 30 === 0) frontRibs += `M${cx} ${soilY}L${x2} ${y2}`;
    else backRibs += `M${cx} ${soilY}L${x2} ${y2}`;
  }
  for (const [f, major] of [[1, true], [0.74, false], [0.46, true], [0.22, false]]) {
    const rr = f1(R * f);
    const arc = `M${f1(cx - rr)} ${soilY}A${rr} ${rr} 0 0 1 ${f1(cx + rr)} ${soilY}`;
    if (major) frontRibs += arc; else backRibs += arc;
  }
  s += `<path d="${backRibs}" stroke="${t.glass}" stroke-width="0.9" stroke-opacity="${dark ? 0.35 : 0.45}" fill="none" stroke-dasharray="3 4"/>`;
  s += `<path d="${frontRibs}" stroke="${t.glass}" stroke-width="1.25" stroke-opacity="${dark ? 0.72 : 0.85}" fill="none"/>`;
  s += `<circle cx="${cx}" cy="${f1(soilY - 58 * k)}" r="${f1(108 * k)}" fill="url(#coreHalo)"/>`;

  s += `<path d="M0 ${soilY} C${W * 0.24} ${soilY - 3} ${W * 0.52} ${soilY + 4} ${W * 0.78} ${soilY - 2} S${W * 0.96} ${soilY + 2} ${W} ${soilY} V${H} H0Z" fill="${t.soilMid}"/>`;
  s += `<path d="M0 ${soilY + 28} C${W * 0.28} ${soilY + 23} ${W * 0.6} ${soilY + 32} ${W} ${soilY + 26} V${H} H0Z" fill="${t.soil}"/>`;
  s += `<path d="M0 ${soilY + 58} C${W * 0.34} ${soilY + 54} ${W * 0.7} ${soilY + 61} ${W} ${soilY + 56} V${H} H0Z" fill="${t.soilDeep}"/>`;
  s += `<path d="M0 ${soilY} C${W * 0.24} ${soilY - 3} ${W * 0.52} ${soilY + 4} ${W * 0.78} ${soilY - 2} S${W * 0.96} ${soilY + 2} ${W} ${soilY}" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.48 : 0.85}" stroke-width="1.15" fill="none"/>`;
  s += soilDots(t, 0, soilY + 8, W, H - soilY - 8, Math.round(W / 14), 3);

  const e = V.traces;
  let rs = `<g fill="none" stroke="${t.traceAlt}" stroke-opacity="${dark ? 0.25 : 0.32}" stroke-width="1.2" stroke-linejoin="round">`;
  rs += `<path d="M-16 18 H-86 L-100 32 H${f1(-290 * e)}"/>`;
  rs += `<path d="M18 18 H76 L92 32 H${f1(Math.max(142 * e, 114))}"/>`;
  rs += `<circle cx="-86" cy="18" r="2.2" fill="${t.soil}"/><circle cx="76" cy="18" r="2.2" fill="${t.soil}"/>`;
  rs += '</g>';

  const roots = [
    { root: 'M0 2 C-5 15 -16 21 -30 25', via: [-30, 25], trace: `M-30 25 H-118 L-134 41 H${f1(-276 * e)}`, end: [-276 * e, 41], col: t.trace, cls: 'trace' },
    { root: 'M2 2 C8 14 18 20 32 23', via: [32, 23], trace: `M32 23 H84 L100 39 H${f1(Math.max(138 * e, 114))}`, end: [Math.max(138 * e, 114), 39], col: t.traceAlt, cls: 'trace2' },
    { root: 'M0 4 C1 18 -2 30 0 43', via: [0, 43], trace: `M0 43 V54 L-12 66 H${f1(-198 * e)}`, end: [-198 * e, 66], col: t.traceAlt, cls: 'trace2' },
    { root: 'M1 3 C6 23 22 39 38 50', via: [38, 50], trace: `M38 50 L54 66 H${f1(Math.max(118 * e, 92))}`, end: [Math.max(118 * e, 92), 66], col: t.trace, cls: 'trace' },
  ];
  for (const rt of roots) {
    rs += `<path d="${rt.root}" fill="none" stroke="${t.constelCyan}" stroke-opacity="${dark ? 0.72 : 0.78}" stroke-width="1.35" stroke-linecap="round"/>`;
    rs += `<path class="${rt.cls}" pathLength="1" stroke-dasharray="1 1" d="${rt.trace}" fill="none" stroke="${rt.col}" stroke-width="1.85" stroke-linejoin="round"/>`;
    rs += `<circle cx="${rt.via[0]}" cy="${rt.via[1]}" r="3.4" fill="${t.soil}" stroke="${rt.col}" stroke-width="1.6"/>`;
    rs += `<circle cx="${f1(rt.end[0])}" cy="${rt.end[1]}" r="6.5" fill="${rt.col}" fill-opacity="${dark ? 0.22 : 0.16}"/>`;
    rs += `<circle cx="${f1(rt.end[0])}" cy="${rt.end[1]}" r="3.4" fill="${rt.col}"/>`;
  }

  const top = -92;
  let sp = '';
  sp += constelStem(t, mode, [[0, 0], [-1, -30], [2, -62], [-1, top]], { w: 1.75, endMag: 2, midMag: 2 });
  sp += `<path d="M-1 ${top} L-10 ${top - 8} M-1 ${top} L9 ${top - 8}" stroke="${t.constelSage}" stroke-width="1.3" stroke-linecap="round"/>`;
  sp += constelLeaf(t, mode, -10, top - 8, -62, 42, 16.5, { shape: 'cot', tipMag: 1, tipCol: dark ? t.star : t.constelCyan, washOp: dark ? 0.17 : 0.15, sw: 1.2 });
  sp += constelLeaf(t, mode, 9, top - 8, 60, 40, 15.5, { shape: 'cot', tipMag: 1, tipCol: dark ? t.star : t.constelCyan, washOp: dark ? 0.17 : 0.15, sw: 1.2 });
  sp += constelLeaf(t, mode, -2, top - 2, -18, 29, 8.6, { shape: 'lance', tipMag: 1, tipCol: t.gold, washOp: dark ? 0.2 : 0.16, sw: 1.15 });
  sp += constelLeaf(t, mode, 1, top - 2, 23, 23, 7, { shape: 'lance', tipMag: 2, tipCol: t.constelCyan, washOp: dark ? 0.18 : 0.15, sw: 1.05 });
  sp += `<circle cx="-1" cy="${top - 42}" r="9" fill="none" stroke="${t.gold}" stroke-opacity="${dark ? 0.3 : 0.36}" stroke-width="0.8" stroke-dasharray="2 2.5"/>`;
  sp += diffractionStar(-1, top - 42, 5.5, t.gold, dark ? 0.95 : 0.88);
  sp += starNode(t, mode, 0, 0, 2, t.gold);

  s += `<g transform="translate(${cx} ${soilY}) scale(${k})">${rs}<g class="sprout">${sp}</g></g>`;

  const [nx, ny, ns] = V.name;
  s += `<text x="${nx}" y="${ny}" class="d ink" font-size="${ns}" letter-spacing="-0.5">${esc(profile.name)}</text>`;
  for (const [x, y, fs, line] of V.tag) {
    s += `<text x="${x}" y="${y}" class="b ink" font-size="${fs}" font-weight="480" style="font-variation-settings:'CASL' 0.85">${esc(line)}</text>`;
  }
  for (const [x, y, fs, line] of V.sub) {
    s += `<text x="${x}" y="${y}" class="b muted" font-size="${fs}" font-weight="430">${esc(line)}</text>`;
  }

  const [px, py, ps] = V.coords;
  const rx0 = px - 12, ry0 = py - 4.2;
  s += `<circle cx="${rx0}" cy="${f1(ry0)}" r="4.5" fill="none" stroke="${t.cyan}" stroke-opacity="0.8" stroke-width="1"/>`;
  s += `<path d="M${rx0 - 7} ${f1(ry0)} H${rx0 - 3} M${rx0 + 3} ${f1(ry0)} H${rx0 + 7} M${rx0} ${f1(ry0 - 7)} V${f1(ry0 - 3)} M${rx0} ${f1(ry0 + 3)} V${f1(ry0 + 7)}" stroke="${t.cyan}" stroke-opacity="0.8" stroke-width="0.9"/>`;
  s += `<circle cx="${rx0}" cy="${f1(ry0)}" r="1.4" fill="${t.gold}"/>`;
  s += `<text x="${px}" y="${py}" class="b" font-size="${ps}" font-weight="460" fill="${t.soilText}">${esc(profile.coords)}</text>`;

  s += `<line x1="${rx}" y1="1.2" x2="${W - rx}" y2="1.2" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.55 : 0.9}" stroke-width="1"/>`;
  s += `</g><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${rx - 0.5}" fill="none" stroke="${t.line}" stroke-width="1"/></svg>`;
  return s;
}

// ---------- Pipeline (Desktop 880x194) ----------
function pipe(t, mode, pipeline) {
  const W = 880, H = 194, n = pipeline.length;
  const dark = mode === 'dark';
  const m = 18, colW = (W - 2 * m) / n;
  const railY = 58;
  const cxs = pipeline.map((_, i) => m + i * colW + colW / 2);

  let s = svgOpen(W, H, t, '', 'Engineering pipeline: ' + pipeline.map((p, i) => `${i + 1}. ${p[0]}: ${p[1]} ${p[2]}`).join('; '));
  s += `<defs>
<linearGradient id="pbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.bgTop}"/><stop offset="1" stop-color="${t.bgBot}"/></linearGradient>
<linearGradient id="railGrad" gradientUnits="userSpaceOnUse" x1="${f1(cxs[0])}" y1="${railY}" x2="${f1(cxs[n - 1])}" y2="${railY}"><stop offset="0" stop-color="${t.sage}"/><stop offset="0.28" stop-color="${t.cyan}"/><stop offset="0.82" stop-color="${t.cyan}"/><stop offset="1" stop-color="${t.gold}"/></linearGradient>
<radialGradient id="endGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${t.gold}" stop-opacity="${dark ? 0.22 : 0.14}"/><stop offset="1" stop-color="${t.gold}" stop-opacity="0"/></radialGradient>
<clipPath id="pc"><rect width="${W}" height="${H}" rx="18"/></clipPath>
</defs><g clip-path="url(#pc)">`;

  s += `<rect width="${W}" height="${H}" fill="url(#pbg)"/>`;
  s += chartGrid(t, 0, 0, W, H, 44);
  s += starField(t, mode, 12, 8, W - 24, H - 16, 26, 88, { maxSpikes: 0 });

  s += `<path d="M-20 42 Q440 94 900 44" fill="none" stroke="${t.cyan}" stroke-opacity="${dark ? 0.16 : 0.22}" stroke-width="1" stroke-dasharray="4 5"/>`;
  s += `<circle cx="${f1(cxs[n - 1])}" cy="${railY + 34}" r="96" fill="url(#endGlow)"/>`;

  const rColW = colW - 6;
  const rColX = cxs[n - 1] - rColW / 2;
  s += `<rect x="${f1(rColX)}" y="18" width="${f1(rColW)}" height="${H - 36}" rx="12" fill="${t.goldBg}" fill-opacity="${dark ? 0.72 : 0.65}" stroke="${t.gold}" stroke-opacity="${dark ? 0.55 : 0.5}" stroke-width="1"/>`;

  s += constelStem(t, mode, [[cxs[0] - 46, railY + 7], [cxs[0] - 28, railY + 1], [cxs[0] - 15, railY]], { w: 1.2, endMag: 3, midMag: 3 });
  s += constelLeaf(t, mode, cxs[0] - 36, railY + 4, -36, 17, 5.8, { compact: true, tipMag: 2 });
  s += constelLeaf(t, mode, cxs[0] - 24, railY + 1, 142, 12, 4.5, { compact: true, tipMag: 3 });

  s += `<line x1="${f1(cxs[0])}" y1="${railY}" x2="${f1(cxs[n - 1])}" y2="${railY}" stroke="url(#railGrad)" stroke-opacity="${dark ? 0.2 : 0.16}" stroke-width="7" stroke-linecap="round"/>`;
  s += `<line x1="${f1(cxs[0])}" y1="${railY}" x2="${f1(cxs[n - 1])}" y2="${railY}" stroke="url(#railGrad)" stroke-width="2.1" stroke-linecap="round"/>`;
  for (let i = 0; i < n - 1; i++) {
    const mx = (cxs[i] + cxs[i + 1]) / 2;
    s += `<circle cx="${f1(mx)}" cy="${railY}" r="6.5" fill="${t.bg}"/>`;
    s += `<path d="M${f1(mx - 2.4)} ${railY - 3.4} L${f1(mx + 2.4)} ${railY} L${f1(mx - 2.4)} ${railY + 3.4}" fill="none" stroke="${i === n - 2 ? t.gold : t.cyan}" stroke-opacity="${dark ? 0.9 : 0.95}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  pipeline.forEach(([title, l1, l2], i) => {
    const cx = cxs[i], last = i === n - 1, first = i === 0;
    const nodeCol = last ? t.gold : first ? t.sage : t.cyan;
    const numInk = last ? t.goldInk : first ? t.sageInk : t.cyanInk;
    const colBoxX = cx - colW / 2 + 3;

    s += `<rect id="tag${i}" x="${f1(colBoxX)}" y="18" width="${f1(colW - 6)}" height="${H - 36}" fill="none"/>`;
    s += `<line x1="${f1(cx)}" y1="${railY + 17}" x2="${f1(cx)}" y2="${railY + 30}" stroke="${nodeCol}" stroke-opacity="${dark ? 0.5 : 0.6}" stroke-width="1"/>`;
    s += `<circle cx="${f1(cx)}" cy="${railY}" r="18.5" fill="${nodeCol}" fill-opacity="${dark ? 0.14 : 0.12}"/>`;
    s += `<circle cx="${f1(cx)}" cy="${railY}" r="14.5" fill="${t.paper}" stroke="${nodeCol}" stroke-width="${last ? 1.7 : 1.35}"/>`;
    if (last) s += `<circle cx="${f1(cx)}" cy="${railY}" r="11.5" fill="none" stroke="${t.gold}" stroke-opacity="0.4" stroke-width="0.75"/>`;
    s += `<text x="${f1(cx)}" y="${f1(railY + 4.3)}" class="b" font-size="12" font-weight="580" fill="${numInk}" text-anchor="middle" data-in="tag${i}">0${i + 1}</text>`;

    s += `<text x="${f1(cx)}" y="${railY + 52}" class="d ink" font-size="15.5" text-anchor="middle" data-in="tag${i}">${esc(title)}</text>`;
    s += `<text x="${f1(cx)}" y="${railY + 76}" class="b muted" font-size="12" font-weight="430" text-anchor="middle" data-in="tag${i}">${esc(l1)}</text>`;
    s += `<text x="${f1(cx)}" y="${railY + 94}" class="b muted" font-size="12" font-weight="430" text-anchor="middle" data-in="tag${i}">${esc(l2)}</text>`;
  });

  s += `<line x1="18" y1="1.2" x2="${W - 18}" y2="1.2" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.55 : 0.9}" stroke-width="1"/>`;
  s += `</g><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="17.5" fill="none" stroke="${t.line}" stroke-width="1"/></svg>`;
  return s;
}

// ---------- Pipeline (Mobile 360px) ----------
function pipeMobile(t, mode, pipeline) {
  const W = 360, n = pipeline.length, dark = mode === 'dark';
  const row = 54, y0 = 22, vx = 34, tx = 66;
  const H = y0 + (n - 1) * row + 44 + 16;
  const firstCy = y0 + 22, lastCy = y0 + (n - 1) * row + 22;

  let s = svgOpen(W, H, t, '', 'Engineering pipeline: ' + pipeline.map((p, i) => `${i + 1}. ${p[0]}: ${p[1]} ${p[2]}`).join('; '));
  s += `<defs>
<linearGradient id="mpbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.bgTop}"/><stop offset="1" stop-color="${t.bgBot}"/></linearGradient>
<linearGradient id="mrail" gradientUnits="userSpaceOnUse" x1="${vx}" y1="${firstCy}" x2="${vx}" y2="${lastCy}"><stop offset="0" stop-color="${t.sage}"/><stop offset="0.3" stop-color="${t.cyan}"/><stop offset="0.82" stop-color="${t.cyan}"/><stop offset="1" stop-color="${t.gold}"/></linearGradient>
<clipPath id="pc"><rect width="${W}" height="${H}" rx="14"/></clipPath>
</defs><g clip-path="url(#pc)">`;

  s += `<rect width="${W}" height="${H}" fill="url(#mpbg)"/>`;
  s += chartGrid(t, 0, 0, W, H, 36);
  s += starField(t, mode, 6, 6, W - 12, H - 12, 20, 99, { maxSpikes: 0 });

  s += `<rect x="14" y="${y0 + (n - 1) * row - 3}" width="${W - 28}" height="50" rx="10" fill="${t.goldBg}" fill-opacity="${dark ? 0.72 : 0.65}" stroke="${t.gold}" stroke-opacity="${dark ? 0.55 : 0.5}" stroke-width="1"/>`;
  s += constelLeaf(t, mode, vx, firstCy - 14, -22, 15, 5, { compact: true, tipMag: 2 });

  s += `<line x1="${vx}" y1="${firstCy}" x2="${vx}" y2="${lastCy}" stroke="url(#mrail)" stroke-opacity="${dark ? 0.2 : 0.16}" stroke-width="6" stroke-linecap="round"/>`;
  s += `<line x1="${vx}" y1="${firstCy}" x2="${vx}" y2="${lastCy}" stroke="url(#mrail)" stroke-width="2" stroke-linecap="round"/>`;

  pipeline.forEach(([title, l1, l2], i) => {
    const y = y0 + i * row, cy = y + 22, last = i === n - 1, first = i === 0;
    const nodeCol = last ? t.gold : first ? t.sage : t.cyan;
    const numInk = last ? t.goldInk : first ? t.sageInk : t.cyanInk;

    s += `<rect id="mtag${i}" x="14" y="${y - 2}" width="${W - 28}" height="48" fill="none"/>`;
    if (i < n - 2) {
      s += `<line x1="${tx}" y1="${y + row - 4}" x2="${W - 20}" y2="${y + row - 4}" stroke="${t.line}" stroke-opacity="0.6" stroke-width="0.8"/>`;
    }
    s += `<circle cx="${vx}" cy="${cy}" r="16" fill="${nodeCol}" fill-opacity="${dark ? 0.14 : 0.12}"/>`;
    s += `<circle cx="${vx}" cy="${cy}" r="12.5" fill="${t.paper}" stroke="${nodeCol}" stroke-width="${last ? 1.6 : 1.3}"/>`;
    s += `<text x="${vx}" y="${f1(cy + 4.1)}" class="b" font-size="12" font-weight="580" fill="${numInk}" text-anchor="middle" data-in="mtag${i}">0${i + 1}</text>`;
    s += `<text x="${tx}" y="${y + 18}" class="d ink" font-size="15.5" data-in="mtag${i}">${esc(title)}</text>`;
    s += `<text x="${tx}" y="${y + 36}" class="b muted" font-size="12" font-weight="430" data-in="mtag${i}">${esc(l1 + ' ' + l2)}</text>`;
  });

  s += `<line x1="14" y1="1.2" x2="${W - 14}" y2="1.2" stroke="${t.lineHi}" stroke-opacity="${dark ? 0.55 : 0.9}" stroke-width="1"/>`;
  s += `</g><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="13.5" fill="none" stroke="${t.line}" stroke-width="1"/></svg>`;
  return s;
}

/**
 * Pure in-memory SVG renderer. Returns a Map<filename, svgString>.
 */
export async function renderAllSvgs(config, receipts = {}) {
  const profile = config.profile;
  const pipeline = normalizePipeline(config.pipeline);
  const projects = config.projects.map((p) => normalizeProject(p, receipts));
  const H_LAYOUT = heroLayout(profile);

  const jobs = [];
  for (const [mode, t] of Object.entries(themes)) {
    jobs.push(
      [`hero-${mode}.svg`, hero(t, mode, H_LAYOUT.desktop, profile)],
      [`hero-mobile-${mode}.svg`, hero(t, mode, H_LAYOUT.mobile, profile)],
      [`pipeline-${mode}.svg`, pipe(t, mode, pipeline)],
      [`pipeline-mobile-${mode}.svg`, pipeMobile(t, mode, pipeline)],
      [`beds-${mode}.svg`, beds(t, mode, projects)],
      [`beds-mobile-${mode}.svg`, bedsMobile(t, mode, projects)],
    );
    for (const p of projects) {
      jobs.push([`packet-${p.id}-${mode}.svg`, packet(t, p, mode)]);
    }
  }

  const results = new Map();
  for (const [name, svg] of jobs) {
    results.set(name, await finalize(svg));
  }
  return results;
}

/**
 * Builds all SVGs and writes them to outDir.
 */
export async function buildAllSvgs(config, receipts, outDir) {
  const svgs = await renderAllSvgs(config, receipts);
  mkdirSync(outDir, { recursive: true });
  const warnings = [...verifyContrast()];
  const sizes = [];

  for (const [name, content] of svgs.entries()) {
    writeFileSync(join(outDir, name), content, 'utf8');
    const kb = Buffer.byteLength(content, 'utf8') / 1024;
    sizes.push({ name, kb });
    if (kb > 150) {
      warnings.push(`SIZE WARNING: ${name} is ${kb.toFixed(1)}KB > 150KB`);
    }
  }
  return { svgs, sizes, warnings };
}
