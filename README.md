# any-thumbnail

An AI agent that designs polished social media thumbnails. Tell it **which platform**, **which style** and **what the topic is**. It returns a thumbnail at that platform's exact size, keeps text out of the areas the platform's own UI covers, and fixes colours when they need it.

| Style | Output |
| --- | --- |
| `professional` | PNG. Restrained palette, clean type, grid or geometric accents |
| `artistic` | PNG. Expressive gradients, editorial or display type, film grain |
| `animated` | MP4 + GIF + poster PNG, as a 4-second seamless loop |

## How it works

```
platform + style + topic (+ optional photo)
        │
        ├─ 1. Platform preset ─────── exact size, aspect ratio, safe zones
        ├─ 2. Photo correction ────── levels, brightness, saturation (only if needed)
        ├─ 3. Design brief (Claude) ─ headline, highlight word, layout, motif, fonts, palette
        ├─ 4. Palette fixes ───────── WCAG contrast for text, vibrancy for accents
        └─ 5. Render ──────────────── HTML/CSS → Chromium → PNG, or frames → ffmpeg → MP4/GIF
```

* **Claude as art director.** `claude-opus-5-5` turns the topic into a short, punchy headline and a full design brief using structured outputs. Server-side refusal fallback is on (`fallbacks: "default"`).
* **Works without a key.** With no Claude credentials (or with `--offline`), a rule-based designer is used instead, so CI and air-gapped runs still produce thumbnails.
* **Deterministic rendering.** Fonts are bundled from npm (`@fontsource`, OFL) and inlined. Animations are stepped frame by frame, not screen-recorded, so output is identical on every machine.

## Platforms

| id | size | notes |
| --- | --- | --- |
| `youtube` | 1280×720 | duration badge bottom-right kept clear |
| `youtube-shorts` | 1080×1920 | |
| `instagram-post` | 1080×1080 | |
| `instagram-portrait` | 1080×1350 | 4:5 |
| `instagram-story` | 1080×1920 | |
| `instagram-reel` | 1080×1920 | content kept inside the 3:4 grid crop |
| `tiktok` | 1080×1920 | right-side buttons and caption area kept clear |
| `x` | 1600×900 | |
| `linkedin` / `linkedin-square` | 1200×627 / 1080×1080 | |
| `facebook` / `facebook-story` | 1200×630 / 1080×1920 | |
| `pinterest` | 1000×1500 | 2:3 |

Aliases such as `yt`, `ig`, `reel`, `twitter`, `fb` and `li` also work. Sizes and safe zones were checked in December 2026 against Buffer's and AdaptlyPost's 2026 guides. They live in [`src/platforms.ts`](src/platforms.ts).

## Quick start

Requirements: Node 20+, ffmpeg (for `animated`), and Chromium through Playwright.

```bash
npm ci
npx playwright install chromium     # skip if you use the Docker image

# Claude credentials (optional; without them the offline designer is used)
ant auth login                      # or: export ANTHROPIC_API_KEY=...

npm run cli -- -p youtube -s professional -t "Kubernetes autoscaling explained for beginners"
npm run cli -- -p instagram-reel -s animated -t "3 pasta recipes under 15 minutes"
npm run cli -- -p linkedin -s artistic -t "Our 2026 engineering offsite" -i ./team-photo.jpg
npm run cli -- --list
```

CLI options: `-H "Exact headline"`, `-i photo.jpg`, `-o outdir`, `--offline`, `--no-color-fix`.

Each run writes the image or video files plus a `.json` manifest with the brief, which designer was used, and every colour adjustment made.

## HTTP API

```bash
npm run build && npm start          # listens on :8080
```

| Method | Path | |
| --- | --- | --- |
| GET | `/healthz` | liveness |
| GET | `/v1/platforms` | presets with sizes and safe zones |
| POST | `/v1/thumbnails` | create a thumbnail |

```bash
curl -X POST localhost:8080/v1/thumbnails \
  -H 'content-type: application/json' \
  -d '{"platform":"youtube","style":"artistic","topic":"I tried living on 5 hours of sleep"}'
```

Body fields: `platform`, `style`, `topic` (required); `headline`, `imageBase64`, `offline`, `noColorFix` (optional).
The response is JSON with the brief and files as base64. Add `?format=file` to get the first file back as raw bytes.
Concurrent renders are capped by `MAX_CONCURRENT_RENDERS` (default 2); extra requests get `429` with `Retry-After`.

## Docker

```bash
docker build -t any-thumbnail .
docker run -p 8080:8080 -e ANTHROPIC_API_KEY any-thumbnail
# CLI inside the container
docker run --rm -v "$PWD/out:/app/out" any-thumbnail node dist/cli.js -p tiktok -s animated -t "Morning routine"
```

The image is based on `mcr.microsoft.com/playwright:v1.65.2-noble`, so Chromium matches the pinned `playwright` package. It adds ffmpeg, emoji fonts and tini, runs as the non-root `pwuser`, and has a health check.

## Configuration

| Env var | Default | |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | none | or use `ant auth login`; without it the offline designer is used |
| `THUMBNAIL_MODEL` | `claude-opus-5-5` | model for the design brief |
| `PORT` | `8080` | API port |
| `MAX_CONCURRENT_RENDERS` | `2` | API render concurrency |
| `CHROMIUM_PATH` | Playwright's | custom Chromium binary |
| `FFMPEG_PATH` | `ffmpeg` | custom ffmpeg binary |

## Development

```bash
npm run typecheck
npm test                 # unit, render, and Claude request/parse tests against a local fake API
npm run samples -- --offline
```

CI (`.github/workflows/ci.yml`) runs typecheck and tests inside the Playwright container and uploads a sample gallery as a build artifact. It then builds the Docker image and smoke-tests the API.

## Roadmap ideas

* Pluggable AI image backgrounds (e.g. an image-generation provider) behind the same brief.
* Several variants per request for A/B testing.
* Brand kits: fixed fonts, colours and logo per user.
