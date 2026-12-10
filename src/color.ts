/**
 * Colour utilities: WCAG contrast checks and automatic palette fixes, so text
 * is always readable at thumbnail size, and a vibrancy pass so thumbnails
 * don't look washed out in a feed.
 */
export interface RGB {
  r: number;
  g: number;
  b: number;
}
export interface HSL {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`Invalid hex colour: ${hex}`);
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let [r, g, b] = [0, 0, 0];
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export const hexToHsl = (hex: string) => rgbToHsl(hexToRgb(hex));
export const hslToHex = (hsl: HSL) => rgbToHex(hslToRgb(hsl));

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Nudge `fg` lighter or darker (keeping its hue) until it reaches `min`
 * contrast against `bg`. Falls back to near-white / near-black.
 */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (contrastRatio(fg, bg) >= min) return fg;
  const hsl = hexToHsl(fg);
  const goLighter = luminance(bg) < 0.4;
  for (let i = 1; i <= 40; i++) {
    const l = goLighter ? Math.min(1, hsl.l + i * 0.025) : Math.max(0, hsl.l - i * 0.025);
    const cand = hslToHex({ ...hsl, l });
    if (contrastRatio(cand, bg) >= min) return cand;
  }
  return goLighter ? "#ffffff" : "#0b0b0f";
}

export interface Palette {
  /** Main background colour. */
  background: string;
  /** Second background colour used for gradients and shapes. */
  backgroundAlt: string;
  /** Headline / body text colour. */
  text: string;
  /** Accent for highlights, badges, underlines. */
  accent: string;
}

export interface ColorReport {
  palette: Palette;
  adjustments: string[];
}

/**
 * Make a palette thumbnail-ready:
 * - text must hit 4.5:1 against both background stops (feeds render small);
 * - muddy, low-saturation accents are boosted so they pop;
 * - accent must stand apart from the background (3:1, WCAG non-text).
 */
export function improvePalette(input: Palette): ColorReport {
  const p = { ...input };
  const adjustments: string[] = [];

  // Text vs both gradient stops: test against the worse one.
  const worstBg =
    contrastRatio(p.text, p.background) < contrastRatio(p.text, p.backgroundAlt)
      ? p.background
      : p.backgroundAlt;
  const fixedText = ensureContrast(p.text, worstBg, 4.5);
  if (fixedText !== p.text) {
    adjustments.push(
      `Text colour ${p.text} → ${fixedText} for readable contrast (${contrastRatio(p.text, worstBg).toFixed(2)}:1 → ${contrastRatio(fixedText, worstBg).toFixed(2)}:1).`,
    );
    p.text = fixedText;
  }

  // Text can't get any lighter/darker: darken (or lighten) the second
  // background stop instead, keeping its hue.
  for (const key of ["background", "backgroundAlt"] as const) {
    if (contrastRatio(p.text, p[key]) >= 4.5) continue;
    const hsl = hexToHsl(p[key]);
    const darken = luminance(p.text) > 0.5;
    let fixed = p[key];
    for (let i = 1; i <= 40 && contrastRatio(p.text, fixed) < 4.5; i++) {
      fixed = hslToHex({ ...hsl, l: darken ? Math.max(0, hsl.l - i * 0.02) : Math.min(1, hsl.l + i * 0.02) });
    }
    adjustments.push(`${key === "background" ? "Background" : "Gradient"} ${p[key]} → ${fixed} so the headline stays readable over it.`);
    p[key] = fixed;
  }

  const acc = hexToHsl(p.accent);
  if (acc.s < 0.45 && acc.l > 0.15 && acc.l < 0.9) {
    const boosted = hslToHex({ ...acc, s: Math.min(1, acc.s + 0.3) });
    adjustments.push(`Accent ${p.accent} → ${boosted}: boosted saturation so it stands out in a feed.`);
    p.accent = boosted;
  }

  const fixedAccent = ensureContrast(p.accent, p.background, 3);
  if (fixedAccent !== p.accent) {
    adjustments.push(`Accent ${p.accent} → ${fixedAccent} to separate it from the background.`);
    p.accent = fixedAccent;
  }

  return { palette: p, adjustments };
}

/** Pick a readable text colour (white-ish or near-black) for a given background. */
export function readableOn(bg: string): string {
  return contrastRatio("#ffffff", bg) >= contrastRatio("#0b0b0f", bg) ? "#ffffff" : "#0b0b0f";
}
