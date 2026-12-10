/**
 * The thumbnail agent: platform + style + topic (+ optional photo) in,
 * finished thumbnail files out.
 *
 *   1. resolve the platform preset (size, aspect ratio, safe zones)
 *   2. colour-correct the photo, if one was given and it needs it
 *   3. ask Claude for a design brief (rule-based fallback when offline)
 *   4. fix the palette for contrast and vibrancy
 *   5. render HTML -> PNG, or -> MP4 + GIF + poster for "animated"
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generateBrief, STYLES, type DesignBrief, type Style } from "./brief.js";
import { improvePalette } from "./color.js";
import { enhanceImage } from "./image.js";
import { resolvePlatform, type PlatformPreset } from "./platforms.js";
import { renderAnimated, renderPng } from "./render.js";
import { buildHtml } from "./template.js";

export interface ThumbnailRequest {
  platform: string;
  style: string;
  topic: string;
  headline?: string;
  /** Raw bytes of an optional photo. */
  image?: Buffer;
  /** Skip Claude and use the rule-based designer. */
  offline?: boolean;
  /** Turn off automatic colour fixes. */
  noColorFix?: boolean;
}

export interface ThumbnailFile {
  name: string;
  mime: string;
  data: Buffer;
}

export interface ThumbnailResult {
  platform: PlatformPreset;
  style: Style;
  brief: DesignBrief;
  briefSource: "claude" | "rules";
  model?: string;
  colorAdjustments: string[];
  files: ThumbnailFile[];
  html: string;
}

export function resolveStyle(s: string): Style {
  const key = s.trim().toLowerCase();
  const aliases: Record<string, Style> = {
    pro: "professional", business: "professional", clean: "professional", corporate: "professional",
    art: "artistic", creative: "artistic", aesthetic: "artistic",
    animation: "animated", motion: "animated", gif: "animated", video: "animated",
  };
  const style = (STYLES as readonly string[]).includes(key) ? (key as Style) : aliases[key];
  if (!style) throw new Error(`Unknown style "${s}". Use one of: ${STYLES.join(", ")}`);
  return style;
}

export async function createThumbnail(req: ThumbnailRequest): Promise<ThumbnailResult> {
  if (!req.topic?.trim()) throw new Error("A topic is required.");
  const platform = resolvePlatform(req.platform);
  const style = resolveStyle(req.style);

  const colorAdjustments: string[] = [];
  let imageDataUrl: string | undefined;
  let imageDominant: string | undefined;
  if (req.image) {
    const enhanced = await enhanceImage(req.image);
    imageDataUrl = enhanced.dataUrl;
    imageDominant = enhanced.analysis.dominant;
    if (!req.noColorFix) colorAdjustments.push(...enhanced.adjustments.map((a) => `Photo: ${a}`));
    if (req.noColorFix) {
      // Still resized for the page, but no corrections reported or applied.
      const { default: sharp } = await import("sharp");
      const plain = await sharp(req.image).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer();
      imageDataUrl = `data:image/jpeg;base64,${plain.toString("base64")}`;
    }
  }

  const { brief, source, model } = await generateBrief(
    { platform, style, topic: req.topic, headline: req.headline, imageDominant },
    { offline: req.offline },
  );

  if (!req.noColorFix) {
    const fixed = improvePalette(brief.palette);
    brief.palette = fixed.palette;
    colorAdjustments.push(...fixed.adjustments.map((a) => `Palette: ${a}`));
  }

  const html = buildHtml({ platform, style, brief, imageDataUrl });
  const base = `${platform.id}-${style}-${slug(brief.headline)}`;
  const files: ThumbnailFile[] = [];
  if (style === "animated") {
    const out = await renderAnimated(html, platform.width, platform.height);
    files.push(
      { name: `${base}.mp4`, mime: "video/mp4", data: out.mp4 },
      { name: `${base}.gif`, mime: "image/gif", data: out.gif },
      { name: `${base}-poster.png`, mime: "image/png", data: out.poster },
    );
  } else {
    files.push({ name: `${base}.png`, mime: "image/png", data: await renderPng(html, platform.width, platform.height) });
  }

  return { platform, style, brief, briefSource: source, model, colorAdjustments, files, html };
}

export async function saveResult(result: ThumbnailResult, outDir: string): Promise<string[]> {
  await mkdir(outDir, { recursive: true });
  const paths: string[] = [];
  for (const f of result.files) {
    const p = join(outDir, f.name);
    await writeFile(p, f.data);
    paths.push(p);
  }
  const manifest = join(outDir, `${result.files[0].name.replace(/\.(png|mp4)$/, "")}.json`);
  await writeFile(manifest, JSON.stringify(summary(result), null, 2));
  paths.push(manifest);
  return paths;
}

export function summary(result: ThumbnailResult) {
  return {
    platform: { id: result.platform.id, label: result.platform.label, width: result.platform.width, height: result.platform.height },
    style: result.style,
    briefSource: result.briefSource,
    model: result.model,
    brief: result.brief,
    colorAdjustments: result.colorAdjustments,
    files: result.files.map((f) => ({ name: f.name, mime: f.mime, bytes: f.data.length })),
  };
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").slice(0, 40) || "thumbnail";
}
