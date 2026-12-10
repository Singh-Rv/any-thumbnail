/**
 * Optional user photo (e.g. a face, product shot or screenshot): measure it
 * and apply colour correction only when it needs it.
 */
import sharp from "sharp";
import { rgbToHex, rgbToHsl } from "./color.js";

export interface ImageAnalysis {
  width: number;
  height: number;
  /** Mean brightness 0-255. */
  brightness: number;
  /** Mean channel standard deviation; low = flat, low-contrast photo. */
  contrast: number;
  /** Saturation (0-1) of the dominant colour. */
  saturation: number;
  dominant: string;
}

export interface EnhancedImage {
  dataUrl: string;
  analysis: ImageAnalysis;
  adjustments: string[];
}

export async function analyzeImage(buf: Buffer): Promise<ImageAnalysis> {
  const img = sharp(buf, { failOn: "none" }).rotate();
  const meta = await img.metadata();
  const stats = await img.stats();
  const rgb = stats.channels.slice(0, 3);
  const brightness = (rgb[0].mean * 0.299 + rgb[1].mean * 0.587 + rgb[2].mean * 0.114);
  const contrast = rgb.reduce((s, c) => s + c.stdev, 0) / rgb.length;
  const d = stats.dominant;
  return {
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    brightness,
    contrast,
    saturation: rgbToHsl(d).s,
    dominant: rgbToHex(d),
  };
}

/**
 * Thresholds were picked by eye on typical phone photos and screenshots.
 * Each fix is applied only when the measurement says the photo needs it.
 */
export async function enhanceImage(buf: Buffer, maxSide = 2000): Promise<EnhancedImage> {
  const analysis = await analyzeImage(buf);
  const adjustments: string[] = [];
  let img = sharp(buf, { failOn: "none" }).rotate().resize({
    width: maxSide,
    height: maxSide,
    fit: "inside",
    withoutEnlargement: true,
  });

  if (analysis.contrast < 52) {
    img = img.normalise({ lower: 1, upper: 99 });
    adjustments.push(`Stretched levels: photo was flat (contrast ${analysis.contrast.toFixed(0)}).`);
  }
  if (analysis.brightness < 85) {
    img = img.modulate({ brightness: 1.2 });
    adjustments.push(`Brightened by 20%: photo was dark (brightness ${analysis.brightness.toFixed(0)}/255).`);
  } else if (analysis.brightness > 200) {
    img = img.linear(0.92, -6);
    adjustments.push(`Pulled highlights down: photo was very bright (${analysis.brightness.toFixed(0)}/255).`);
  }
  if (analysis.saturation < 0.35) {
    img = img.modulate({ saturation: 1.25 });
    adjustments.push("Boosted saturation by 25% so colours hold up at small sizes.");
  }
  // A light sharpen always helps after downscaling for a thumbnail.
  img = img.sharpen({ sigma: 0.8 });

  const out = await img.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return {
    dataUrl: `data:image/jpeg;base64,${out.toString("base64")}`,
    analysis,
    adjustments,
  };
}
