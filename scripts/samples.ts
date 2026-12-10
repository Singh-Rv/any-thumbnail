/** Renders a small gallery across platforms and styles into ./samples-out. */
import { parseArgs } from "node:util";
import { createThumbnail, saveResult } from "../src/agent.js";
import { closeBrowser } from "../src/render.js";

const { values } = parseArgs({
  options: { offline: { type: "boolean", default: false }, out: { type: "string", default: "samples-out" } },
});

const JOBS = [
  { platform: "youtube", style: "professional", topic: "Kubernetes autoscaling explained for beginners in 2026" },
  { platform: "youtube", style: "artistic", topic: "I tried living on 5 hours of sleep for 30 days" },
  { platform: "instagram-post", style: "artistic", topic: "Slow mornings and coffee rituals" },
  { platform: "instagram-reel", style: "animated", topic: "3 pasta recipes under 15 minutes" },
  { platform: "tiktok", style: "artistic", topic: "5 AI tools that save me hours every week" },
  { platform: "linkedin", style: "professional", topic: "How we cut our cloud bill by 40% with spot instances" },
  { platform: "x", style: "animated", topic: "Launching our open-source CLI v2" },
  { platform: "pinterest", style: "artistic", topic: "Minimalist Scandinavian living room ideas" },
];

try {
  for (const job of JOBS) {
    const r = await createThumbnail({ ...job, offline: values.offline });
    const paths = await saveResult(r, values.out!);
    console.log(`${job.platform}/${job.style}: ${r.brief.headline} → ${paths[0]}`);
  }
} finally {
  await closeBrowser();
}
