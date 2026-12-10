/**
 * Exercises the Claude path against a local fake of the Messages API, so the
 * request shape and response parsing are covered without a real key.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { generateBrief } from "../src/brief.js";
import { PLATFORMS } from "../src/platforms.js";

const canned = {
  headline: "Autoscale Like a Pro",
  highlight: "Autoscale",
  subheadline: "HPA, VPA and Karpenter in 10 minutes",
  badge: "2026",
  icon: "⚙️",
  layout: "split",
  motif: "grid",
  fontPairing: "tech",
  palette: { background: "#0b1220", backgroundAlt: "#14233d", text: "#f5f7fb", accent: "#3ee0b5" },
  rationale: "Dark technical palette with a single mint accent reads well at small sizes.",
};

test("Claude brief request and parsing", async () => {
  let body: any;
  let headers: any;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      body = JSON.parse(raw);
      headers = req.headers;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5",
        stop_reason: "end_turn", stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
        content: [{ type: "text", text: JSON.stringify(canned) }],
      }));
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  const { port } = server.address() as AddressInfo;
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.ANTHROPIC_API_KEY = "test-key";
  try {
    const r = await generateBrief({ platform: PLATFORMS.youtube, style: "professional", topic: "Kubernetes autoscaling" });
    assert.equal(r.source, "claude");
    assert.equal(r.brief.headline, canned.headline);
    assert.equal(body.model, "claude-opus-5-5");
    assert.equal(body.fallbacks, "default");
    assert.equal(body.output_config.format.type, "json_schema");
    assert.equal(body.output_config.format.schema.additionalProperties, false);
    assert.match(String(headers["anthropic-beta"]), /server-side-fallback-2026-07-01/);
    assert.match(body.messages[0].content, /1280x720/);
  } finally {
    server.close();
    delete process.env.ANTHROPIC_BASE_URL;
    delete process.env.ANTHROPIC_API_KEY;
  }
});
