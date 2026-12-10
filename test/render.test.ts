import assert from "node:assert/strict";
import { after, test } from "node:test";
import sharp from "sharp";
import { createThumbnail } from "../src/agent.js";
import { closeBrowser } from "../src/render.js";

after(() => closeBrowser());

test("renders a PNG at the exact platform size (offline)", async () => {
  const r = await createThumbnail({ platform: "youtube", style: "professional", topic: "Terraform state explained", offline: true });
  assert.equal(r.files.length, 1);
  const meta = await sharp(r.files[0].data).metadata();
  assert.equal(meta.format, "png");
  assert.equal(meta.width, 1280);
  assert.equal(meta.height, 720);
});

test("colour-corrects a flat photo and still renders", async () => {
  const flat = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#6d6f73" } })
    .composite([{ input: Buffer.from('<svg width="800" height="600"><circle cx="400" cy="300" r="150" fill="#76716a"/></svg>') }])
    .jpeg()
    .toBuffer();
  const r = await createThumbnail({ platform: "instagram-post", style: "artistic", topic: "Studio portrait tips", image: flat, offline: true });
  assert.ok(r.colorAdjustments.some((a) => a.startsWith("Photo:")));
  const meta = await sharp(r.files[0].data).metadata();
  assert.equal(meta.width, 1080);
  assert.equal(meta.height, 1080);
});

test("animated style produces MP4, GIF and poster", { timeout: 180_000 }, async () => {
  const r = await createThumbnail({ platform: "x", style: "animated", topic: "Release notes v2", offline: true });
  const names = r.files.map((f) => f.name);
  assert.ok(names.some((n) => n.endsWith(".mp4")));
  assert.ok(names.some((n) => n.endsWith(".gif")));
  assert.ok(names.some((n) => n.endsWith("-poster.png")));
  const mp4 = r.files.find((f) => f.mime === "video/mp4")!;
  assert.equal(mp4.data.subarray(4, 8).toString("ascii"), "ftyp");
});
