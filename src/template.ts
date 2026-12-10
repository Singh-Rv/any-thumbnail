/**
 * Builds a self-contained HTML page for one thumbnail. Everything (fonts,
 * photo, decoration) is inlined so the page renders offline and identically
 * everywhere. Animations are pure CSS with periods that divide LOOP_SECONDS,
 * so the exported clip loops seamlessly.
 */
import type { DesignBrief, Style } from "./brief.js";
import { hexToRgb, readableOn, luminance } from "./color.js";
import { fontFaceCss, PAIRINGS } from "./fonts.js";
import { orientation, type PlatformPreset } from "./platforms.js";

export const LOOP_SECONDS = 4;

export interface TemplateInput {
  platform: PlatformPreset;
  style: Style;
  brief: DesignBrief;
  /** Colour-corrected photo as a data URL. */
  imageDataUrl?: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function rgba(hex: string, a: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function headlineHtml(brief: DesignBrief): string {
  const hl = brief.highlight.trim().toLowerCase();
  let done = false;
  return brief.headline
    .split(/\s+/)
    .map((w) => {
      const bare = w.replace(/[^\p{L}\p{N}'-]/gu, "").toLowerCase();
      if (!done && hl && bare === hl.replace(/[^\p{L}\p{N}'-]/gu, "")) {
        done = true;
        return `<span class="hl">${esc(w)}</span>`;
      }
      return `<span class="w">${esc(w)}</span>`;
    })
    .join(" ");
}

function motifHtml(motif: DesignBrief["motif"], W: number, H: number): string {
  const m = Math.min(W, H);
  switch (motif) {
    case "orbs":
      return `
        <div class="orb o1" style="width:${m * 0.95}px;height:${m * 0.95}px;left:${W * 0.55}px;top:${-m * 0.25}px"></div>
        <div class="orb o2" style="width:${m * 0.8}px;height:${m * 0.8}px;left:${-m * 0.2}px;top:${H - m * 0.55}px"></div>
        <div class="orb o3" style="width:${m * 0.5}px;height:${m * 0.5}px;left:${W * 0.35}px;top:${H * 0.45}px"></div>`;
    case "waves": {
      // Period = W/2 so shifting by W/2 loops seamlessly.
      const period = W / 2;
      const wave = (amp: number, y: number) => {
        let d = `M0 ${y}`;
        for (let x = 0; x < W * 2; x += period) {
          d += ` C ${x + period * 0.25} ${y - amp}, ${x + period * 0.25} ${y - amp}, ${x + period * 0.5} ${y}`;
          d += ` S ${x + period * 0.75} ${y + amp}, ${x + period} ${y}`;
        }
        return `${d} L ${W * 2} ${H} L 0 ${H} Z`;
      };
      return `
        <svg class="waves w1" width="${W * 2}" height="${H}" viewBox="0 0 ${W * 2} ${H}"><path d="${wave(m * 0.05, H * 0.72)}"/></svg>
        <svg class="waves w2" width="${W * 2}" height="${H}" viewBox="0 0 ${W * 2} ${H}"><path d="${wave(m * 0.07, H * 0.8)}"/></svg>
        <svg class="waves w3" width="${W * 2}" height="${H}" viewBox="0 0 ${W * 2} ${H}"><path d="${wave(m * 0.04, H * 0.88)}"/></svg>`;
    }
    case "grid":
      return `<div class="grid"></div>`;
    case "rays":
      return `<div class="rays"></div>`;
    case "shapes":
      return `
        <div class="ring r1" style="width:${m * 0.7}px;height:${m * 0.7}px;left:${W - m * 0.45}px;top:${-m * 0.2}px"></div>
        <div class="ring r2" style="width:${m * 0.38}px;height:${m * 0.38}px;left:${W - m * 0.3}px;top:${H - m * 0.32}px"></div>
        <div class="square" style="width:${m * 0.16}px;height:${m * 0.16}px;left:${W * 0.08}px;top:${H - m * 0.22}px"></div>
        <div class="dots" style="width:${m * 0.3}px;height:${m * 0.2}px;left:${W * 0.62}px;top:${H * 0.1}px"></div>`;
    case "grain":
      return `<div class="mesh"></div>`;
  }
}

export function buildHtml(input: TemplateInput): string {
  const { platform: p, style, brief } = input;
  const W = p.width, H = p.height, m = Math.min(W, H);
  const pal = brief.palette;
  const font = PAIRINGS[brief.fontPairing];
  const animated = style === "animated";
  const orient = orientation(p);
  const pad = Math.round(m * 0.045);
  const box = {
    left: p.safe.left + pad,
    top: p.safe.top + pad,
    width: W - p.safe.left - p.safe.right - pad * 2,
    height: H - p.safe.top - p.safe.bottom - pad * 2,
  };
  const darkBg = luminance(pal.background) < 0.35;
  const img = input.imageDataUrl;
  let layout = brief.layout;
  // Guard against layouts that do not fit the canvas shape.
  if (orient === "portrait" && (layout === "left" || layout === "split")) layout = "stacked";
  if (orient === "landscape" && layout === "stacked") layout = "split";

  const icon = brief.icon.trim();
  const sidePanel = layout === "left" || layout === "split";
  const fullBleed = !!img && (layout === "centered" || (layout === "left" && orient !== "landscape"));

  const badge = brief.badge.trim()
    ? `<div class="badge">${esc(brief.badge.trim())}</div>`
    : "";
  const topIcon = icon && !sidePanel && !(img && layout === "stacked") ? `<div class="icon top">${esc(icon)}</div>` : "";
  const sub = brief.subheadline.trim() ? `<p class="sub">${esc(brief.subheadline.trim())}</p>` : "";
  const bar = style === "professional" ? `<div class="bar"></div>` : "";

  let visual = "";
  if (sidePanel) {
    if (img && !fullBleed) {
      visual = layout === "split" ? `<div class="visual card"><img src="${img}" alt=""></div>` : `<div class="visual bleed-right"><img src="${img}" alt=""></div>`;
    } else if (icon) {
      visual = `<div class="visual iconwrap"><div class="halo"></div><div class="icon big">${esc(icon)}</div></div>`;
    }
  } else if (layout === "stacked" && img) {
    visual = `<div class="visual stackimg"><img src="${img}" alt=""></div>`;
  }
  const hasVisualSide = sidePanel && !!visual;
  const textWidthPct = hasVisualSide ? (layout === "split" ? 56 : 60) : sidePanel ? 82 : 100;
  const align = layout === "centered" || layout === "stacked" ? "center" : "left";

  const textShadow = luminance(pal.text) > 0.5 ? `0 ${m * 0.004}px ${m * 0.02}px rgba(0,0,0,.35)` : "none";
  const badgeText = readableOn(pal.accent);

  const css = `
${fontFaceCss()}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${pal.background}}
#canvas{position:relative;width:${W}px;height:${H}px;overflow:hidden;color:${pal.text};
  font-family:"${font.body}",sans-serif;-webkit-font-smoothing:antialiased;
  background:${
    style === "professional"
      ? `radial-gradient(ellipse at 88% 12%, ${rgba(pal.backgroundAlt, 0.9)} 0%, transparent 60%), ${pal.background}`
      : `radial-gradient(ellipse at 85% 15%, ${rgba(pal.accent, 0.35)} 0%, transparent 55%), linear-gradient(135deg, ${pal.background} 0%, ${pal.background} 30%, ${pal.backgroundAlt} 130%)`
  }}
.bg{position:absolute;inset:0;overflow:hidden}
.vignette{position:absolute;inset:0;background:radial-gradient(ellipse at center, transparent 55%, ${darkBg ? "rgba(0,0,0,.35)" : "rgba(0,0,0,.06)"} 100%)}
.grainlayer{position:absolute;inset:-50%;opacity:${style === "artistic" || brief.motif === "grain" ? 0.22 : 0.08};mix-blend-mode:overlay;
  background-image:url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
  )}")}
.orb{position:absolute;border-radius:50%;filter:blur(${m * 0.035}px);opacity:.75}
.o1{background:radial-gradient(circle at 35% 35%, ${pal.accent}, ${rgba(pal.accent, 0)} 70%)}
.o2{background:radial-gradient(circle at 50% 50%, ${pal.backgroundAlt}, ${rgba(pal.backgroundAlt, 0)} 70%)}
.o3{background:radial-gradient(circle at 50% 50%, ${rgba(pal.text, 0.35)}, ${rgba(pal.text, 0)} 70%)}
.waves{position:absolute;left:0;top:0}
.w1 path{fill:${rgba(pal.accent, 0.22)}}
.w2 path{fill:${rgba(pal.backgroundAlt, 0.45)}}
.w3 path{fill:${rgba(pal.background, 0.55)}}
.grid{position:absolute;inset:${-m / 12}px;
  background-image:linear-gradient(${rgba(pal.text, 0.07)} 1px, transparent 1px),linear-gradient(90deg, ${rgba(pal.text, 0.07)} 1px, transparent 1px);
  background-size:${m / 12}px ${m / 12}px;
  -webkit-mask-image:radial-gradient(ellipse at 70% 40%, #000 20%, transparent 75%)}
.rays{position:absolute;left:${W * 0.7 - Math.max(W, H)}px;top:${H * 0.35 - Math.max(W, H)}px;width:${Math.max(W, H) * 2}px;height:${Math.max(W, H) * 2}px;
  background:repeating-conic-gradient(from 0deg, ${rgba(pal.accent, 0.16)} 0deg 6deg, transparent 6deg 15deg);
  -webkit-mask-image:radial-gradient(circle at center, #000 0%, transparent 60%)}
.ring{position:absolute;border-radius:50%;border:${m * 0.018}px solid ${rgba(pal.accent, 0.55)}}
.r2{border-color:${rgba(pal.text, 0.18)}}
.square{position:absolute;background:${rgba(pal.backgroundAlt, 0.8)};transform:rotate(18deg);border-radius:${m * 0.012}px}
.dots{position:absolute;background-image:radial-gradient(${rgba(pal.text, 0.28)} 22%, transparent 24%);background-size:${m * 0.035}px ${m * 0.035}px}
.mesh{position:absolute;inset:0;background:
  radial-gradient(ellipse at 15% 85%, ${rgba(pal.backgroundAlt, 0.85)} 0%, transparent 55%),
  radial-gradient(ellipse at 90% 10%, ${rgba(pal.accent, 0.6)} 0%, transparent 50%)}
.fullbleed{position:absolute;inset:0}
.fullbleed img{width:100%;height:100%;object-fit:cover}
.fullbleed::after{content:"";position:absolute;inset:0;background:
  linear-gradient(${orient === "portrait" ? "180deg" : "90deg"}, ${rgba(pal.background, 0.25)} 0%, ${rgba(pal.background, 0.7)} 55%, ${rgba(pal.background, 0.88)} 100%)}
.content{position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;
  display:flex;flex-direction:${layout === "stacked" ? "column" : "row"};align-items:center;
  justify-content:${layout === "centered" || layout === "stacked" ? "center" : "space-between"};gap:${m * 0.04}px}
.textarea{position:relative;width:${textWidthPct}%;height:${layout === "stacked" && visual ? "52%" : "100%"};display:flex;flex-direction:column;justify-content:center;align-items:${align === "center" ? "center" : "flex-start"};text-align:${align}}
.text{display:flex;flex-direction:column;align-items:inherit;gap:${m * 0.022}px;width:100%}
h1{font-family:"${font.headline}",serif;font-weight:${font.headlineWeight};line-height:${font.lineHeight};letter-spacing:${font.letterSpacing};
  ${font.uppercase ? "text-transform:uppercase;" : ""}text-wrap:balance;overflow-wrap:normal;word-break:keep-all;width:100%;text-shadow:${textShadow}}
h1 .hl{color:${pal.accent};${
    animated
      ? `background:linear-gradient(100deg, ${pal.accent} 0%, ${pal.accent} 35%, ${pal.text} 50%, ${pal.accent} 65%, ${pal.accent} 100%);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;`
      : ""
  }}
.sub{font-weight:${font.bodyWeight};opacity:.88;line-height:1.25;max-width:${align === "center" ? "92%" : "95%"}}
.badge{display:inline-block;background:${pal.accent};color:${badgeText};font-family:"${font.body}",sans-serif;font-weight:700;
  letter-spacing:.08em;text-transform:uppercase;padding:.35em .8em;border-radius:999px;font-size:${Math.round(m * 0.03)}px}
.bar{width:${m * 0.12}px;height:${m * 0.012}px;background:${pal.accent};border-radius:99px}
.icon{font-family:"Noto Color Emoji",sans-serif;line-height:1}
.icon.top{font-size:${m * 0.13}px}
.visual{position:relative;flex:1;height:100%;display:flex;align-items:center;justify-content:center}
.iconwrap .icon.big{font-size:${m * 0.3}px;position:relative;filter:drop-shadow(0 ${m * 0.02}px ${m * 0.04}px rgba(0,0,0,.35))}
.iconwrap .halo{position:absolute;width:${m * 0.5}px;height:${m * 0.5}px;border-radius:50%;
  background:radial-gradient(circle, ${rgba(pal.accent, 0.55)} 0%, ${rgba(pal.accent, 0)} 70%)}
.card img{width:100%;height:${orient === "landscape" ? "92%" : "80%"};object-fit:cover;border-radius:${m * 0.03}px;
  box-shadow:0 ${m * 0.03}px ${m * 0.08}px rgba(0,0,0,.45);border:${m * 0.008}px solid ${rgba(pal.text, 0.9)};${style === "artistic" ? "transform:rotate(2.5deg);" : ""}}
.card{height:100%}
.bleed-right{position:absolute;right:${-(p.safe.right + pad)}px;top:${-(p.safe.top + pad)}px;width:${W * 0.45}px;height:${H}px}
.bleed-right img{width:100%;height:100%;object-fit:cover;-webkit-mask-image:linear-gradient(90deg, transparent 0%, #000 35%)}
.stackimg{width:100%;flex:none;height:44%}
.stackimg img{width:100%;height:100%;object-fit:cover;border-radius:${m * 0.04}px;box-shadow:0 ${m * 0.03}px ${m * 0.08}px rgba(0,0,0,.45)}
${animated ? animationCss(W, m) : ""}
`;

  const textBlock = `
    <div class="textarea"><div class="text">
      ${badge}${topIcon}
      <h1>${headlineHtml(brief)}</h1>
      ${bar}${sub}
    </div></div>`;

  const contentInner =
    layout === "stacked" ? `${visual}${textBlock}` : `${textBlock}${sidePanel ? visual : ""}`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head>
<body><div id="canvas">
  <div class="bg">${motifHtml(brief.motif, W, H)}</div>
  ${fullBleed ? `<div class="fullbleed"><img src="${img}" alt=""></div>` : ""}
  <div class="vignette"></div><div class="grainlayer"></div>
  <div class="content">${contentInner}</div>
</div>
<script>${fitScript(m, font.uppercase)}</script>
</body></html>`;
}

/** Periods are LOOP_SECONDS or an exact divisor of it, so the clip loops cleanly. */
function animationCss(W: number, m: number): string {
  const L = LOOP_SECONDS;
  return `
@keyframes orbit{0%{transform:translate(0,0)}25%{transform:translate(${m * 0.06}px,${m * 0.04}px)}50%{transform:translate(0,${m * 0.08}px)}75%{transform:translate(${-m * 0.06}px,${m * 0.04}px)}100%{transform:translate(0,0)}}
@keyframes orbit2{0%{transform:translate(0,0) scale(1)}50%{transform:translate(${m * 0.08}px,${-m * 0.05}px) scale(1.12)}100%{transform:translate(0,0) scale(1)}}
@keyframes waveL{from{transform:translateX(0)}to{transform:translateX(${-W / 2}px)}}
@keyframes waveR{from{transform:translateX(${-W / 2}px)}to{transform:translateX(0)}}
@keyframes pan{from{transform:translate(0,0)}to{transform:translate(${m / 12}px,${m / 12}px)}}
@keyframes spin{from{transform:rotate(0)}to{transform:rotate(15deg)}}
@keyframes spinFull{from{transform:rotate(18deg)}to{transform:rotate(${18 + 90}deg)}}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(${-m * 0.008}px)}}
@keyframes bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(${-m * 0.02}px) rotate(3deg)}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes shimmer{from{background-position:100% 0}to{background-position:-50% 0}}
@keyframes glow{0%,100%{opacity:.6;transform:scale(1)}50%{opacity:1;transform:scale(1.12)}}
@keyframes ringpulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
.o1{animation:orbit ${L}s ease-in-out infinite}
.o2{animation:orbit2 ${L}s ease-in-out infinite}
.o3{animation:orbit ${L / 2}s ease-in-out infinite reverse}
.w1{animation:waveL ${L}s linear infinite}
.w2{animation:waveR ${L}s linear infinite}
.w3{animation:waveL ${L / 2}s linear infinite}
.grid{animation:pan ${L}s linear infinite}
.rays{animation:spin ${L}s linear infinite}
.r1{animation:ringpulse ${L / 2}s ease-in-out infinite}
.r2{animation:ringpulse ${L}s ease-in-out infinite reverse}
.square{animation:spinFull ${L}s linear infinite}
.mesh{animation:orbit2 ${L}s ease-in-out infinite}
.text{animation:float ${L}s ease-in-out infinite}
.icon{animation:bob ${L / 2}s ease-in-out infinite;display:inline-block}
.badge{animation:pulse ${L / 2}s ease-in-out infinite}
.halo{animation:glow ${L / 2}s ease-in-out infinite}
h1 .hl{animation:shimmer ${L / 2}s linear infinite}
`;
}

/**
 * Runs in the page: shrink the headline until the whole text block fits its
 * box with no word overflowing, then signal readiness to the renderer.
 */
function fitScript(m: number, uppercase: boolean): string {
  return `
(async () => {
  await document.fonts.ready;
  const area = document.querySelector('.textarea');
  const h1 = document.querySelector('h1');
  const sub = document.querySelector('.sub');
  const max = ${m * (uppercase ? 0.22 : 0.17)}, min = ${m * 0.04};
  const fits = (size) => {
    h1.style.fontSize = size + 'px';
    if (sub) sub.style.fontSize = Math.max(${m * 0.03}, Math.min(${m * 0.05}, size * 0.3)) + 'px';
    const lh = parseFloat(getComputedStyle(h1).lineHeight) || size;
    const lines = Math.round(h1.scrollHeight / lh);
    const wordsOk = [...h1.querySelectorAll('span')].every(s => s.offsetWidth <= h1.clientWidth + 1);
    return area.scrollHeight <= area.clientHeight + 1 && h1.scrollWidth <= h1.clientWidth + 1 && wordsOk && lines <= 4;
  };
  let lo = min, hi = max;
  if (fits(hi)) lo = hi; else {
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  }
  fits(Math.floor(lo));
  window.__thumbReady = true;
})();`;
}
