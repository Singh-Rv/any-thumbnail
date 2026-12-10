import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveStyle } from "../src/agent.js";
import { DesignBriefSchema, ruleBasedBrief } from "../src/brief.js";
import { contrastRatio, ensureContrast, improvePalette } from "../src/color.js";
import { orientation, PLATFORMS, resolvePlatform } from "../src/platforms.js";
import { buildHtml } from "../src/template.js";

test("platform presets have sane sizes and safe zones", () => {
  for (const p of Object.values(PLATFORMS)) {
    assert.ok(p.width >= 600 && p.height >= 600 || p.id === "linkedin" || p.id === "facebook", p.id);
    assert.ok(p.safe.left + p.safe.right < p.width / 2, `${p.id} horizontal safe zone too big`);
    assert.ok(p.safe.top + p.safe.bottom < p.height / 2, `${p.id} vertical safe zone too big`);
  }
});

test("platform aliases resolve", () => {
  assert.equal(resolvePlatform("YT").id, "youtube");
  assert.equal(resolvePlatform("Instagram Story").id, "instagram-story");
  assert.equal(resolvePlatform("twitter").id, "x");
  assert.throws(() => resolvePlatform("myspace"), /Unknown platform/);
  assert.equal(orientation(PLATFORMS.youtube), "landscape");
  assert.equal(orientation(PLATFORMS.tiktok), "portrait");
  assert.equal(orientation(PLATFORMS["instagram-post"]), "square");
});

test("style aliases resolve", () => {
  assert.equal(resolveStyle("Professional"), "professional");
  assert.equal(resolveStyle("creative"), "artistic");
  assert.equal(resolveStyle("gif"), "animated");
  assert.throws(() => resolveStyle("time"), /Unknown style/);
});

test("ensureContrast reaches the requested ratio", () => {
  const fixed = ensureContrast("#777777", "#808080", 4.5);
  assert.ok(contrastRatio(fixed, "#808080") >= 4.5 || ["#ffffff", "#0b0b0f"].includes(fixed));
  assert.equal(ensureContrast("#ffffff", "#000000"), "#ffffff");
});

test("improvePalette fixes unreadable text and reports it", () => {
  const { palette, adjustments } = improvePalette({
    background: "#f0f0f0", backgroundAlt: "#e0e0e0", text: "#cccccc", accent: "#8a8f99",
  });
  assert.ok(contrastRatio(palette.text, palette.background) >= 4.5);
  assert.ok(contrastRatio(palette.text, palette.backgroundAlt) >= 4.5);
  assert.ok(adjustments.length >= 1);
});

test("improvePalette leaves a good palette alone", () => {
  const good = { background: "#0f172a", backgroundAlt: "#1e293b", text: "#f8fafc", accent: "#38bdf8" };
  const { palette, adjustments } = improvePalette(good);
  assert.deepEqual(palette, good);
  assert.equal(adjustments.length, 0);
});

test("rule-based brief is valid, deterministic and fits the canvas shape", () => {
  for (const platform of Object.values(PLATFORMS)) {
    for (const style of ["professional", "artistic", "animated"] as const) {
      const req = { platform, style, topic: "Kubernetes autoscaling explained for beginners in 2026" };
      const a = ruleBasedBrief(req);
      assert.deepEqual(a, ruleBasedBrief(req));
      DesignBriefSchema.parse(a);
      if (orientation(platform) === "portrait") assert.equal(a.layout, "stacked");
    }
  }
  const b = ruleBasedBrief({ platform: PLATFORMS.youtube, style: "professional", topic: "x", headline: "Exact Words" });
  assert.equal(b.headline, "Exact Words");
});

test("template escapes user text and includes the highlight", () => {
  const brief = ruleBasedBrief({ platform: PLATFORMS.youtube, style: "artistic", topic: "Ship <script>alert(1)</script> faster" });
  const html = buildHtml({ platform: PLATFORMS.youtube, style: "artistic", brief });
  assert.ok(!html.includes("<script>alert(1)"));
  assert.ok(html.includes('class="hl"'));
  assert.ok(html.includes("width:1280px"));
});

test("only the animated style carries keyframes", () => {
  const mk = (style: "professional" | "animated") =>
    buildHtml({ platform: PLATFORMS.tiktok, style, brief: ruleBasedBrief({ platform: PLATFORMS.tiktok, style, topic: "Morning routine" }) });
  assert.ok(mk("animated").includes("@keyframes"));
  assert.ok(!mk("professional").includes("@keyframes"));
});
