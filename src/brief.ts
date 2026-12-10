/**
 * The "art director" step: turn (platform, style, topic) into a concrete
 * design brief. Uses Claude when ANTHROPIC_API_KEY (or `ant auth login`) is
 * available, otherwise a deterministic rule-based fallback so the tool still
 * works offline and in CI.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { orientation, type PlatformPreset } from "./platforms.js";

export const STYLES = ["professional", "artistic", "animated"] as const;
export type Style = (typeof STYLES)[number];

export const LAYOUTS = ["centered", "left", "split", "stacked"] as const;
export const MOTIFS = ["orbs", "waves", "grid", "rays", "shapes", "grain"] as const;
export const FONT_PAIRINGS = ["modern", "editorial", "impact", "tech"] as const;

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const DesignBriefSchema = z.object({
  headline: z.string().describe("2-6 punchy words shown huge on the thumbnail. No trailing period."),
  highlight: z.string().describe("One word copied exactly from the headline to colour with the accent. Empty string for none."),
  subheadline: z.string().describe("Optional supporting line, max 9 words. Empty string for none."),
  badge: z.string().describe("Optional tiny label such as NEW, GUIDE, 2026, EP 12. Max 12 characters. Empty string for none."),
  icon: z.string().describe("Optional single emoji that fits the topic. Empty string for none."),
  layout: z.enum(LAYOUTS),
  motif: z.enum(MOTIFS).describe("Background decoration."),
  fontPairing: z.enum(FONT_PAIRINGS).describe(
    "modern = clean sans (Inter); editorial = elegant serif (Playfair/DM Serif); impact = tall condensed caps (Bebas Neue); tech = geometric sans (Space Grotesk).",
  ),
  palette: z.object({
    background: Hex,
    backgroundAlt: Hex,
    text: Hex,
    accent: Hex,
  }),
  rationale: z.string().describe("One sentence on why these choices fit the topic, platform and style."),
});
export type DesignBrief = z.infer<typeof DesignBriefSchema>;

export interface BriefRequest {
  platform: PlatformPreset;
  style: Style;
  topic: string;
  /** Use this exact headline instead of letting the agent write one. */
  headline?: string;
  /** Dominant colour of a user photo, so the palette can match it. */
  imageDominant?: string;
}

export interface BriefResult {
  brief: DesignBrief;
  source: "claude" | "rules";
  model?: string;
}

const MODEL = process.env.THUMBNAIL_MODEL ?? "claude-opus-5-5";

const SYSTEM = `You are a senior thumbnail art director. You design scroll-stopping, classy, professional social media thumbnails.

Rules for great thumbnails:
- The headline is the hero: 2-6 words, concrete, curiosity-driven, readable at 160px wide. Never restate the whole topic; distil it.
- One focal point. Strong value contrast between text and background. At most one accent colour.
- Match the platform's culture: YouTube = bold and high-energy; LinkedIn = credible and calm; Instagram/Pinterest = aesthetic and editorial; TikTok/Shorts/Reels = loud, vertical, centred.
- Style "professional": restrained palette, clean sans or editorial serif, layout left/split, motif grid/shapes/waves.
- Style "artistic": expressive palette and gradients, editorial or impact type, motif orbs/waves/rays/grain, more mood.
- Style "animated": same visual rules; it will be rendered as a short looping motion clip, so prefer motifs that move well (orbs, waves, rays, shapes) and short headlines.
- Portrait canvases suit layout "stacked" or "centered"; landscape suits "left" or "split"; square suits "centered" or "left".
- Pick colours as hex. Text must contrast strongly with both background colours.
- If a photo colour is given, build the palette around it so the photo feels integrated.`;

export async function generateBrief(req: BriefRequest, opts: { offline?: boolean } = {}): Promise<BriefResult> {
  if (opts.offline || !(await hasCredentials())) {
    return { brief: ruleBasedBrief(req), source: "rules" };
  }
  const client = new Anthropic();
  const p = req.platform;
  const userText = [
    `Platform: ${p.label} (${p.id}), canvas ${p.width}x${p.height}px, ${orientation(p)}.`,
    `Style: ${req.style}.`,
    `Topic: ${req.topic}`,
    req.headline ? `Use exactly this headline: "${req.headline}"` : "",
    req.imageDominant ? `The user supplied a photo; its dominant colour is ${req.imageDominant}.` : "",
    "Return the design brief.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    // On a policy decline the API retries on Anthropic's recommended fallback model.
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(DesignBriefSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content: userText }],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    // Never fail the whole job over the copywriting step.
    return { brief: ruleBasedBrief(req), source: "rules" };
  }
  const brief = response.parsed_output as DesignBrief;
  if (req.headline) brief.headline = req.headline;
  return { brief, source: "claude", model: response.model };
}

async function hasCredentials(): Promise<boolean> {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  // `ant auth login` stores a profile the SDK picks up automatically.
  const { existsSync } = await import("node:fs");
  const { homedir } = await import("node:os");
  return existsSync(`${homedir()}/.config/anthropic`);
}

/* ------------------------------------------------------------------ */
/* Offline fallback                                                    */
/* ------------------------------------------------------------------ */

type Pal = DesignBrief["palette"];

const PALETTES: Record<Style, Pal[]> = {
  professional: [
    { background: "#0f172a", backgroundAlt: "#1e293b", text: "#f8fafc", accent: "#38bdf8" },
    { background: "#0b1d2a", backgroundAlt: "#12344d", text: "#ffffff", accent: "#f5b942" },
    { background: "#f7f5f0", backgroundAlt: "#e8e2d6", text: "#14141a", accent: "#c2410c" },
    { background: "#111111", backgroundAlt: "#262626", text: "#fafafa", accent: "#22c55e" },
    { background: "#eef2ff", backgroundAlt: "#c7d2fe", text: "#111827", accent: "#4f46e5" },
  ],
  artistic: [
    { background: "#1a0b2e", backgroundAlt: "#ff6b6b", text: "#fff7ed", accent: "#ffd166" },
    { background: "#0d3b66", backgroundAlt: "#f95738", text: "#faf0ca", accent: "#ee964b" },
    { background: "#2b193d", backgroundAlt: "#2c8c99", text: "#fdf6ec", accent: "#f4a259" },
    { background: "#f2e8cf", backgroundAlt: "#a7c957", text: "#1b261c", accent: "#bc4749" },
    { background: "#10002b", backgroundAlt: "#7b2cbf", text: "#ffffff", accent: "#ff9e00" },
  ],
  animated: [
    { background: "#05050f", backgroundAlt: "#3a0ca3", text: "#ffffff", accent: "#f72585" },
    { background: "#001219", backgroundAlt: "#005f73", text: "#e9fdfb", accent: "#ee9b00" },
    { background: "#14001f", backgroundAlt: "#ff006e", text: "#ffffff", accent: "#ffbe0b" },
    { background: "#0b132b", backgroundAlt: "#3a506b", text: "#ffffff", accent: "#5bc0be" },
  ],
};

const STOPWORDS = new Set(
  "a an the of for to in on and or with how why what is are your you my our from into about at by vs this that these those it its be using".split(" "),
);

const EMOJI: [RegExp, string][] = [
  [/\b(ai|ml|llm|gpt|claude|neural|robot)\b/i, "🤖"],
  [/\b(cloud|aws|azure|gcp|serverless)\b/i, "☁️"],
  [/\b(kubernetes|k8s|docker|container|devops|deploy|ci|cd)\b/i, "⚙️"],
  [/\b(security|hack|cyber|secure)\b/i, "🔐"],
  [/\b(money|finance|invest|stock|crypto|budget|salary)\b/i, "💰"],
  [/\b(food|recipe|cook|kitchen|bake)\b/i, "🍳"],
  [/\b(travel|trip|vacation|flight)\b/i, "✈️"],
  [/\b(fitness|workout|gym|health|run)\b/i, "💪"],
  [/\b(game|gaming|play)\b/i, "🎮"],
  [/\b(music|song|guitar)\b/i, "🎵"],
  [/\b(code|coding|program|developer|javascript|python|rust)\b/i, "💻"],
  [/\b(growth|grow|scale|marketing|seo)\b/i, "📈"],
];

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

const SMALL = new Set("a an the of for to in on and or with at by vs from into".split(" "));

function titleCase(s: string): string {
  return s
    .split(" ")
    .map((w, i) => {
      if (/[A-Z0-9]/.test(w.slice(1)) || /^\d/.test(w)) return w; // keep "AI", "K8s", "5x"
      if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
      return w[0].toUpperCase() + w.slice(1);
    })
    .join(" ");
}

export function ruleBasedBrief(req: BriefRequest): DesignBrief {
  const topic = req.topic.trim().replace(/\s+/g, " ").replace(/[.!,;:]+$/, "");
  const h = hash(`${topic}|${req.style}|${req.platform.id}`);
  const year = /\b20\d\d\b/.exec(topic)?.[0];
  const badge = year ?? (/(guide|tutorial|how to)/i.test(topic) ? "GUIDE" : "");
  let words = topic.split(" ").filter((w) => w !== year);
  while (words.length > 1 && SMALL.has(words[words.length - 1].toLowerCase())) words.pop();
  const shortened = words.length > 7;
  if (shortened) words = words.filter((w, i) => i === 0 || !STOPWORDS.has(w.toLowerCase())).slice(0, 6);
  const headline = req.headline ?? titleCase(words.join(" "));
  const longest = headline
    .split(" ")
    .filter((w) => !STOPWORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
    .sort((a, b) => b.length - a.length)[0] ?? "";
  const subheadline = shortened ? topic[0].toUpperCase() + topic.slice(1) : "";

  const orient = orientation(req.platform);
  const layout: DesignBrief["layout"] =
    orient === "portrait" ? "stacked" : orient === "square" ? "centered" : req.style === "professional" ? "left" : "split";
  const motifs: Record<Style, DesignBrief["motif"][]> = {
    professional: ["grid", "shapes", "waves"],
    artistic: ["orbs", "waves", "rays", "grain"],
    animated: ["orbs", "waves", "rays", "shapes"],
  };
  const fonts: Record<Style, DesignBrief["fontPairing"][]> = {
    professional: ["modern", "tech", "editorial"],
    artistic: ["editorial", "impact"],
    animated: ["impact", "modern", "tech"],
  };
  const pick = <T>(arr: T[], salt: number) => arr[(h >>> salt) % arr.length];

  const emoji = EMOJI.find(([re]) => re.test(topic))?.[1] ?? "";

  return {
    headline,
    highlight: longest,
    subheadline: subheadline.length > 70 ? `${subheadline.slice(0, 67)}…` : subheadline,
    badge,
    icon: emoji,
    layout,
    motif: pick(motifs[req.style], 3),
    fontPairing: pick(fonts[req.style], 7),
    palette: { ...pick(PALETTES[req.style], 11) },
    rationale: "Rule-based design (no Claude credentials found): curated palette and layout for the platform's orientation.",
  };
}
