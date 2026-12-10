/**
 * Minimal HTTP API (no framework, so the container stays small).
 *
 *   GET  /healthz                 liveness
 *   GET  /v1/platforms            presets with sizes and safe zones
 *   POST /v1/thumbnails           JSON body, see README
 *        ?format=json (default)   files returned base64 in JSON
 *        ?format=file             first file streamed back as the response body
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import { createThumbnail, summary } from "./agent.js";
import { PLATFORMS } from "./platforms.js";
import { closeBrowser } from "./render.js";

const MAX_BODY = 15 * 1024 * 1024; // 15 MB (base64 photo)
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_RENDERS ?? 2);
let inFlight = 0;

const Body = z.object({
  platform: z.string().min(1),
  style: z.string().min(1),
  topic: z.string().min(1).max(500),
  headline: z.string().max(80).optional(),
  imageBase64: z.string().optional(),
  offline: z.boolean().optional(),
  noColorFix: z.boolean().optional(),
});

function send(res: ServerResponse, status: number, body: unknown) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(data) });
  res.end(data);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Request body too large"), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/healthz") return send(res, 200, { ok: true });
  if (req.method === "GET" && url.pathname === "/v1/platforms") return send(res, 200, Object.values(PLATFORMS));
  if (req.method !== "POST" || url.pathname !== "/v1/thumbnails") return send(res, 404, { error: "Not found" });

  if (inFlight >= MAX_CONCURRENT) {
    res.setHeader("retry-after", "5");
    return send(res, 429, { error: "Busy rendering, retry shortly" });
  }
  inFlight++;
  try {
    let json: unknown;
    try {
      json = JSON.parse(await readBody(req));
    } catch (e) {
      const status = (e as { status?: number }).status ?? 400;
      return send(res, status, { error: status === 413 ? "Request body too large" : "Body must be JSON" });
    }
    const parsed = Body.safeParse(json);
    if (!parsed.success) return send(res, 400, { error: "Invalid request", issues: parsed.error.issues });
    const b = parsed.data;

    let result;
    try {
      result = await createThumbnail({
        platform: b.platform,
        style: b.style,
        topic: b.topic,
        headline: b.headline,
        image: b.imageBase64 ? Buffer.from(b.imageBase64.replace(/^data:[^,]+,/, ""), "base64") : undefined,
        offline: b.offline,
        noColorFix: b.noColorFix,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Bad platform/style names are client errors; anything else is ours.
      const client = /^Unknown (platform|style)|topic is required/.test(msg);
      if (!client) console.error(e);
      return send(res, client ? 400 : 500, { error: client ? msg : "Rendering failed" });
    }

    if (url.searchParams.get("format") === "file") {
      const f = result.files[0];
      res.writeHead(200, {
        "content-type": f.mime,
        "content-length": f.data.length,
        "content-disposition": `inline; filename="${f.name}"`,
      });
      return res.end(f.data);
    }
    return send(res, 200, {
      ...summary(result),
      files: result.files.map((f) => ({ name: f.name, mime: f.mime, base64: f.data.toString("base64") })),
    });
  } finally {
    inFlight--;
  }
}

const port = Number(process.env.PORT ?? 8080);
const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: "Internal error" });
  });
});

server.listen(port, () => console.log(`any-thumbnail API listening on :${port}`));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    closeBrowser().finally(() => process.exit(0));
  });
}
