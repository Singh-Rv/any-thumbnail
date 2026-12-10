/**
 * Platform presets: canvas size and "safe zone" insets (px) where the
 * platform's own UI (buttons, captions, timestamps, progress bars) may cover
 * the image. Text and key elements are laid out inside the safe area.
 *
 * Sources (checked 2026-12): Buffer "Social Media Image Sizes in 2026",
 * AdaptlyPost "Social media safe zones 2026".
 */
export interface SafeZone {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PlatformPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Platform UI overlay insets, in px. */
  safe: SafeZone;
  /** Short note for humans about the format. */
  note?: string;
}

const pad = (n: number): SafeZone => ({ top: n, right: n, bottom: n, left: n });

export const PLATFORMS: Record<string, PlatformPreset> = {
  youtube: {
    id: "youtube",
    label: "YouTube video thumbnail",
    width: 1280,
    height: 720,
    // Timestamp badge sits bottom-right; keep generous margins.
    safe: { top: 48, right: 64, bottom: 72, left: 64 },
    note: "16:9. The duration badge covers the bottom-right corner.",
  },
  "youtube-shorts": {
    id: "youtube-shorts",
    label: "YouTube Shorts cover",
    width: 1080,
    height: 1920,
    safe: { top: 120, right: 96, bottom: 360, left: 60 },
  },
  "instagram-post": {
    id: "instagram-post",
    label: "Instagram feed (square)",
    width: 1080,
    height: 1080,
    safe: pad(64),
  },
  "instagram-portrait": {
    id: "instagram-portrait",
    label: "Instagram feed (portrait 4:5)",
    width: 1080,
    height: 1350,
    safe: pad(64),
  },
  "instagram-story": {
    id: "instagram-story",
    label: "Instagram Story",
    width: 1080,
    height: 1920,
    safe: { top: 250, right: 64, bottom: 300, left: 64 },
  },
  "instagram-reel": {
    id: "instagram-reel",
    label: "Instagram Reel cover",
    width: 1080,
    height: 1920,
    // Profile grid crops reels to 3:4 (1080x1440) around the centre, so keep
    // the important content inside that band as well as clear of the UI.
    safe: { top: 240, right: 96, bottom: 310, left: 60 },
    note: "Grid shows a centred 3:4 crop; content is kept inside it.",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok cover",
    width: 1080,
    height: 1920,
    safe: { top: 160, right: 140, bottom: 420, left: 60 },
  },
  x: {
    id: "x",
    label: "X (Twitter) in-stream image",
    width: 1600,
    height: 900,
    safe: pad(64),
  },
  linkedin: {
    id: "linkedin",
    label: "LinkedIn post / link image",
    width: 1200,
    height: 627,
    safe: pad(56),
  },
  "linkedin-square": {
    id: "linkedin-square",
    label: "LinkedIn post (square)",
    width: 1080,
    height: 1080,
    safe: pad(64),
  },
  facebook: {
    id: "facebook",
    label: "Facebook post / link image",
    width: 1200,
    height: 630,
    safe: pad(56),
  },
  "facebook-story": {
    id: "facebook-story",
    label: "Facebook Story / Reel",
    width: 1080,
    height: 1920,
    safe: { top: 200, right: 64, bottom: 320, left: 64 },
  },
  pinterest: {
    id: "pinterest",
    label: "Pinterest pin (2:3)",
    width: 1000,
    height: 1500,
    safe: { top: 64, right: 64, bottom: 120, left: 64 },
  },
};

/** Friendly aliases people actually type. */
const ALIASES: Record<string, string> = {
  yt: "youtube",
  "youtube-thumbnail": "youtube",
  shorts: "youtube-shorts",
  instagram: "instagram-post",
  ig: "instagram-post",
  insta: "instagram-post",
  story: "instagram-story",
  reel: "instagram-reel",
  reels: "instagram-reel",
  twitter: "x",
  tt: "tiktok",
  fb: "facebook",
  li: "linkedin",
  pin: "pinterest",
};

export function resolvePlatform(name: string): PlatformPreset {
  const key = name.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const preset = PLATFORMS[key] ?? PLATFORMS[ALIASES[key] ?? ""];
  if (!preset) {
    throw new Error(
      `Unknown platform "${name}". Known: ${Object.keys(PLATFORMS).join(", ")}`,
    );
  }
  return preset;
}

export type Orientation = "landscape" | "portrait" | "square";

export function orientation(p: PlatformPreset): Orientation {
  const r = p.width / p.height;
  if (r > 1.15) return "landscape";
  if (r < 0.87) return "portrait";
  return "square";
}
