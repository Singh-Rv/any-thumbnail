#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createThumbnail, saveResult } from "./agent.js";
import { STYLES } from "./brief.js";
import { PLATFORMS } from "./platforms.js";
import { closeBrowser } from "./render.js";

const HELP = `any-thumbnail: generate a platform-ready thumbnail

Usage:
  any-thumbnail -p <platform> -s <style> -t "<topic>" [options]

Options:
  -p, --platform   ${Object.keys(PLATFORMS).join(", ")}
  -s, --style      ${STYLES.join(", ")}
  -t, --topic      What the post or video is about
  -H, --headline   Use this exact headline
  -i, --image      Optional photo to feature (auto colour-corrected)
  -o, --out        Output directory (default: ./out)
      --offline    Do not call Claude; use the built-in rule-based designer
      --no-color-fix  Keep the palette and photo exactly as they are
      --list       List platforms with sizes
  -h, --help

Claude credentials: \`ant auth login\` or set ANTHROPIC_API_KEY. Without them the
rule-based designer is used automatically.`;

async function main() {
  const { values } = parseArgs({
    options: {
      platform: { type: "string", short: "p" },
      style: { type: "string", short: "s" },
      topic: { type: "string", short: "t" },
      headline: { type: "string", short: "H" },
      image: { type: "string", short: "i" },
      out: { type: "string", short: "o", default: "out" },
      offline: { type: "boolean", default: false },
      "no-color-fix": { type: "boolean", default: false },
      list: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) return console.log(HELP);
  if (values.list) {
    for (const p of Object.values(PLATFORMS)) console.log(`${p.id.padEnd(20)} ${`${p.width}x${p.height}`.padEnd(10)} ${p.label}`);
    return;
  }
  if (!values.platform || !values.style || !values.topic) {
    console.error(HELP);
    process.exitCode = 2;
    return;
  }

  const result = await createThumbnail({
    platform: values.platform,
    style: values.style,
    topic: values.topic,
    headline: values.headline,
    image: values.image ? await readFile(values.image) : undefined,
    offline: values.offline,
    noColorFix: values["no-color-fix"],
  });
  const paths = await saveResult(result, values.out!);

  console.log(`✔ ${result.platform.label} · ${result.platform.width}x${result.platform.height} · ${result.style}`);
  console.log(`  Headline: ${result.brief.headline}  (designed by ${result.briefSource === "claude" ? result.model : "rules"})`);
  console.log(`  ${result.brief.rationale}`);
  for (const a of result.colorAdjustments) console.log(`  • ${a}`);
  for (const p of paths) console.log(`  → ${p}`);
}

main()
  .catch((e) => {
    console.error(`✖ ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => closeBrowser());
