/**
 * Renders the HTML page with headless Chromium. Static styles become a PNG;
 * the animated style is captured frame by frame (deterministic, no screen
 * recording) and encoded with ffmpeg into an MP4 and a GIF.
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { LOOP_SECONDS } from "./template.js";

let browserPromise: Promise<Browser> | undefined;

export function getBrowser(): Promise<Browser> {
  browserPromise ??= chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--font-render-hinting=none", "--disable-dev-shm-usage"],
  });
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise) {
    const pending = browserPromise;
    browserPromise = undefined;
    const b = await pending.catch(() => undefined);
    await b?.close();
  }
}

async function openPage(html: string, width: number, height: number): Promise<Page> {
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForFunction(() => (window as unknown as { __thumbReady?: boolean }).__thumbReady === true, null, {
    timeout: 15000,
  });
  return page;
}

export async function renderPng(html: string, width: number, height: number): Promise<Buffer> {
  const page = await openPage(html, width, height);
  try {
    return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
  } finally {
    await page.close();
  }
}

export interface AnimatedOutput {
  mp4: Buffer;
  gif: Buffer;
  poster: Buffer;
}

export interface AnimatedOptions {
  fps?: number;
  gifFps?: number;
  gifWidth?: number;
}

export async function renderAnimated(
  html: string,
  width: number,
  height: number,
  opts: AnimatedOptions = {},
): Promise<AnimatedOutput> {
  const fps = opts.fps ?? 30;
  const gifFps = opts.gifFps ?? 12;
  // GIFs get heavy fast: cap the long side at 640px unless asked otherwise.
  const gifWidth = opts.gifWidth ?? Math.round((width * Math.min(1, 640 / Math.max(width, height))) / 2) * 2;
  const frames = Math.round(LOOP_SECONDS * fps);
  const dir = await mkdtemp(join(tmpdir(), "thumb-"));
  const page = await openPage(html, width, height);
  try {
    // Freeze every CSS animation and step time manually: frame-perfect and
    // independent of machine speed.
    await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
    let poster: Buffer | undefined;
    for (let i = 0; i < frames; i++) {
      const t = (i / fps) * 1000;
      await page.evaluate((ms) => document.getAnimations().forEach((a) => (a.currentTime = ms)), t);
      // JPEG frames encode ~3x faster than PNG; quality 95 is visually
      // lossless before x264 compresses them again anyway.
      const posterFrame = i === Math.round(frames * 0.25);
      if (posterFrame) poster = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
      const buf = await page.screenshot({ type: "jpeg", quality: 95, clip: { x: 0, y: 0, width, height } });
      await writeFile(join(dir, `f${String(i).padStart(4, "0")}.jpg`), buf);
    }
    const mp4Path = join(dir, "out.mp4");
    const gifPath = join(dir, "out.gif");
    await ffmpeg([
      "-y", "-framerate", String(fps), "-i", join(dir, "f%04d.jpg"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
      "-movflags", "+faststart", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", mp4Path,
    ]);
    await ffmpeg([
      "-y", "-framerate", String(fps), "-i", join(dir, "f%04d.jpg"),
      "-filter_complex",
      `fps=${gifFps},scale=${gifWidth}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`,
      "-loop", "0", gifPath,
    ]);
    return { mp4: await readFile(mp4Path), gif: await readFile(gifPath), poster: poster! };
  } finally {
    await page.close();
    await rm(dir, { recursive: true, force: true });
  }
}

function ffmpeg(args: string[]): Promise<void> {
  const bin = process.env.FFMPEG_PATH || "ffmpeg";
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ["-hide_banner", "-loglevel", "error", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => reject(new Error(`Could not run ffmpeg (${bin}): ${e.message}`)));
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err}`))));
  });
}
