// Design tokens: Night Observatory (dark) & Daylight Celestial Blueprint (light).
// Ink tokens (ink, muted, cyanInk, goldInk, sageInk, soilText) are WCAG AA >= 4.5:1 for text.
// Graphic tokens (cyan, gold, sage, moonLine, trace, traceAlt, stem) are >= 3:1 against their grounds.

export const themes = {
  dark: {
    // Atmospheric sky & observatory slate-pine grounds
    bgTop: '#0A1218',
    bg: '#101A21',
    bgBot: '#15232B',
    // Layered card surfaces (elevated header -> card plate -> recessed viewport)
    paper: '#141F27',
    paperBot: '#101A21',
    paperElevated: '#1A2832',
    shadowPlate: '#091016',
    window: '#0C151D',
    windowTop: '#081017',
    windowBot: '#13212C',
    // Stratified earth / PCB substrate
    soil: '#091016',
    soilMid: '#0D171F',
    soilDeep: '#070C11',
    soilDot: '#213542',
    ridgeFar: '#12202A',
    ridgeNear: '#0E1922',
    // Typography & structural hairlines
    ink: '#EBF1F4',
    muted: '#96ACB8',
    line: '#263B48',
    lineHi: '#3E5B6D',
    grid: '#233846',
    glass: '#334E5E',
    // Celestial Cyan + Starlight Gold + Sage Green + Moon Silver-Cyan (ZERO pink, ZERO orange/carrot)
    cyan: '#6EC1D6',
    cyanInk: '#7DD2E8',
    cyanDeep: '#245E73',
    cyanBg: '#132B36',
    gold: '#E8B04B',
    goldInk: '#F0BD5E',
    goldDeep: '#7A581B',
    goldBg: '#2A2315',
    sage: '#7FB07A',
    sageInk: '#92C48D',
    sageDeep: '#3E6B42',
    sageBg: '#16291D',
    stem: '#86BA81',
    // Moon / Starlight Radish constellation tokens
    moonWash: '#9BD6E8',
    moonCore: '#E6F5FA',
    moonLine: '#D6EEF6',
    constelSage: '#94CA8E',
    constelCyan: '#7ED2E8',
    // Circuit traces & stars
    trace: '#E8B04B',
    traceAlt: '#6EC1D6',
    soilText: '#96ACB8',
    cube: '#091016',
    sticker: '#E9EFEA',
    star: '#F4F9FC',
    // Opacities
    olOp: 0.72,
    wash: 0.22,
    halo: 0.24,
    gridOp: 0.34,
  },
  light: {
    // Cool-mineral star-chart paper grounds (Engraved Daylight Celestial Atlas)
    bgTop: '#F3F7F9',
    bg: '#EBF1F4',
    bgBot: '#E1EBF0',
    // Layered blueprint plate surfaces
    paper: '#F7FAFB',
    paperBot: '#EFF5F7',
    paperElevated: '#E8F0F4',
    shadowPlate: '#CDDCE4',
    window: '#DEEAF1',
    windowTop: '#D4E3EC',
    windowBot: '#E8F2F6',
    // Stratified mineral slate-earth substrate
    soil: '#D2DCE1',
    soilMid: '#DCE5E9',
    soilDeep: '#C6D2D8',
    soilDot: '#9DB0BA',
    ridgeFar: '#CEDCE3',
    ridgeNear: '#C1D2DB',
    // Typography & structural hairlines
    ink: '#15232B',
    muted: '#425663',
    line: '#B6C8D3',
    lineHi: '#FFFFFF',
    grid: '#B6C9D4',
    glass: '#97B0BF',
    // Deep Astral Indigo/Teal + Rich Brass/Amber + Deep Pine Sage (WCAG AA >= 3:1 graphics, >= 4.5:1 text)
    cyan: '#1F6A84',
    cyanInk: '#175469',
    cyanDeep: '#154B5E',
    cyanBg: '#D8EAF0',
    gold: '#A3630C',
    goldInk: '#824D06',
    goldDeep: '#704205',
    goldBg: '#F2E7D2',
    sage: '#2D6C3A',
    sageInk: '#22592E',
    sageDeep: '#1D4A26',
    sageBg: '#DCECE0',
    stem: '#276133',
    // Moon / Starlight Radish constellation tokens (high-contrast star-atlas engraved astral teal)
    moonWash: '#7CB3C7',
    moonCore: '#F4FAFC',
    moonLine: '#174E66',
    constelSage: '#235C30',
    constelCyan: '#17556E',
    // Circuit traces & stars
    trace: '#8F5407',
    traceAlt: '#195B73',
    soilText: '#1A2D38',
    cube: '#192933',
    sticker: '#F8FBFA',
    star: '#174E66',
    // Opacities
    olOp: 0.85,
    wash: 0.18,
    halo: 0.18,
    gridOp: 0.48,
  },
};

export function luminance(hex) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Verifies WCAG AA contrast across dark and light Night Observatory themes.
 * Returns an array of violation descriptions (empty array when all pairs pass).
 */
export function verifyContrast() {
  const violations = [];
  const check = (label, fg, bg, min) => {
    const ratio = contrast(fg, bg);
    if (ratio < min) {
      violations.push(`${label}: ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`);
    }
  };

  for (const [mode, t] of Object.entries(themes)) {
    // Text pairings (>= 4.5:1)
    check(`${mode} ink/paper`, t.ink, t.paper, 4.5);
    check(`${mode} ink/bg`, t.ink, t.bg, 4.5);
    check(`${mode} ink/goldBg`, t.ink, t.goldBg, 4.5);
    check(`${mode} muted/paper`, t.muted, t.paper, 4.5);
    check(`${mode} muted/goldBg`, t.muted, t.goldBg, 4.5);
    check(`${mode} muted/bg`, t.muted, t.bg, 4.5);
    check(`${mode} muted/bgBot`, t.muted, t.bgBot, 4.5);
    check(`${mode} cyanInk/cyanBg`, t.cyanInk, t.cyanBg, 4.5);
    check(`${mode} sageInk/sageBg`, t.sageInk, t.sageBg, 4.5);
    check(`${mode} cyanInk/paper`, t.cyanInk, t.paper, 4.5);
    check(`${mode} sageInk/paper`, t.sageInk, t.paper, 4.5);
    check(`${mode} goldInk/paper`, t.goldInk, t.paper, 4.5);
    check(`${mode} soilText/soil`, t.soilText, t.soil, 4.5);
    check(`${mode} soilText/soilDeep`, t.soilText, t.soilDeep, 4.5);

    // Non-text graphical pairings (>= 3.0:1)
    check(`${mode} trace/soil`, t.trace, t.soil, 3.0);
    check(`${mode} trace/soilMid`, t.trace, t.soilMid, 3.0);
    check(`${mode} traceAlt/soil`, t.traceAlt, t.soil, 3.0);
    check(`${mode} traceAlt/soilMid`, t.traceAlt, t.soilMid, 3.0);
    check(`${mode} constelSage/window`, t.constelSage, t.window, 3.0);
    check(`${mode} constelSage/bg`, t.constelSage, t.bg, 3.0);
    check(`${mode} constelCyan/window`, t.constelCyan, t.window, 3.0);
    check(`${mode} moonLine/window`, t.moonLine, t.window, 3.0);
    check(`${mode} moonLine/soilMid`, t.moonLine, t.soilMid, 3.0);
    check(`${mode} gold/paper`, t.gold, t.paper, 3.0);
    check(`${mode} cyan/window`, t.cyan, t.window, 3.0);
  }

  return violations;
}
