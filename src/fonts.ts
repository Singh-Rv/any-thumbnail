/**
 * Fonts are bundled from npm (@fontsource, OFL licensed) and inlined as data
 * URIs, so rendering is identical on a laptop, in Docker and in CI, with no
 * network access needed at render time.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { DesignBrief } from "./brief.js";

const require = createRequire(import.meta.url);

interface FontFile {
  family: string;
  pkg: string;
  file: string;
  weight: number;
  style?: "normal" | "italic";
}

const FILES: FontFile[] = [
  { family: "Inter", pkg: "@fontsource/inter", file: "inter-latin-400-normal.woff2", weight: 400 },
  { family: "Inter", pkg: "@fontsource/inter", file: "inter-latin-600-normal.woff2", weight: 600 },
  { family: "Inter", pkg: "@fontsource/inter", file: "inter-latin-800-normal.woff2", weight: 800 },
  { family: "Inter", pkg: "@fontsource/inter", file: "inter-latin-900-normal.woff2", weight: 900 },
  { family: "Playfair Display", pkg: "@fontsource/playfair-display", file: "playfair-display-latin-700-normal.woff2", weight: 700 },
  { family: "Playfair Display", pkg: "@fontsource/playfair-display", file: "playfair-display-latin-900-normal.woff2", weight: 900 },
  { family: "DM Serif Display", pkg: "@fontsource/dm-serif-display", file: "dm-serif-display-latin-400-normal.woff2", weight: 400 },
  { family: "DM Serif Display", pkg: "@fontsource/dm-serif-display", file: "dm-serif-display-latin-400-italic.woff2", weight: 400, style: "italic" },
  { family: "Bebas Neue", pkg: "@fontsource/bebas-neue", file: "bebas-neue-latin-400-normal.woff2", weight: 400 },
  { family: "Space Grotesk", pkg: "@fontsource/space-grotesk", file: "space-grotesk-latin-500-normal.woff2", weight: 500 },
  { family: "Space Grotesk", pkg: "@fontsource/space-grotesk", file: "space-grotesk-latin-700-normal.woff2", weight: 700 },
];

export interface FontSpec {
  headline: string;
  headlineWeight: number;
  /** Headline is set in caps (condensed display faces). */
  uppercase: boolean;
  /** Tight line-height for display type. */
  lineHeight: number;
  letterSpacing: string;
  body: string;
  bodyWeight: number;
}

export const PAIRINGS: Record<DesignBrief["fontPairing"], FontSpec> = {
  modern: { headline: "Inter", headlineWeight: 900, uppercase: false, lineHeight: 1.02, letterSpacing: "-0.03em", body: "Inter", bodyWeight: 600 },
  editorial: { headline: "Playfair Display", headlineWeight: 900, uppercase: false, lineHeight: 1.05, letterSpacing: "-0.01em", body: "Inter", bodyWeight: 400 },
  impact: { headline: "Bebas Neue", headlineWeight: 400, uppercase: true, lineHeight: 0.92, letterSpacing: "0.01em", body: "Space Grotesk", bodyWeight: 500 },
  tech: { headline: "Space Grotesk", headlineWeight: 700, uppercase: false, lineHeight: 1.0, letterSpacing: "-0.03em", body: "Space Grotesk", bodyWeight: 500 },
};

let cached: string | undefined;

export function fontFaceCss(): string {
  if (cached) return cached;
  cached = FILES.map((f) => {
    const path = require.resolve(`${f.pkg}/files/${f.file}`);
    const b64 = readFileSync(path).toString("base64");
    return `@font-face{font-family:"${f.family}";font-style:${f.style ?? "normal"};font-weight:${f.weight};font-display:block;src:url(data:font/woff2;base64,${b64}) format("woff2");}`;
  }).join("\n");
  return cached;
}
