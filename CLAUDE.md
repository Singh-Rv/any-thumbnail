# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`any-thumbnail` is a TypeScript (ESM, Node 20+) agent that turns **platform + style + topic** (plus an optional photo) into a thumbnail at the platform's exact size. Styles are `professional` and `artistic` (PNG) and `animated` (MP4 + GIF + poster PNG, 4-second seamless loop). It ships as a CLI, a framework-free HTTP API, and a Docker image.

## Commands

```bash
npm ci
npx playwright install chromium   # not needed inside the Playwright Docker image / CI container
npm run typecheck                 # tsc --noEmit
npm test                          # node:test via tsx, runs test/*.test.ts
npx tsx --test test/unit.test.ts                          # one test file
npx tsx --test --test-name-pattern="aliases" test/unit.test.ts   # one test by name
npm run cli -- -p youtube -s professional -t "Topic" [--offline] [-H "Headline"] [-i photo.jpg] [-o outdir]
npm run cli -- --list             # list platforms
npm run samples -- --offline      # render a gallery into ./samples-out
npm run build && npm start        # compiled API on :8080 (npm run dev runs it via tsx)
docker build -t any-thumbnail .
```

Runtime needs: Chromium via Playwright (pinned `playwright@1.65.2`), and `ffmpeg` on PATH for the `animated` style and its test. `test/render.test.ts` launches a real browser and ffmpeg; `test/unit.test.ts` and `test/claude.test.ts` do not.

## Architecture

The pipeline lives in `src/agent.ts` (`createThumbnail`); CLI (`src/cli.ts`), API (`src/server.ts`) and `scripts/samples.ts` are thin wrappers around it.

1. **Platform preset** (`platforms.ts`): `resolvePlatform` maps ids and aliases (`yt`, `ig`, `twitter`, ...) to a preset with `width`, `height` and `safe` insets, which are the areas the platform's own UI covers. The template lays all text inside the safe area. Sizes and safe zones were sourced from 2026 guides, so re-verify before changing them.
2. **Photo correction** (`image.ts`): sharp analyses the photo, applies levels/brightness/saturation only when needed, returns a data URL and its dominant colour, and lists each adjustment.
3. **Design brief** (`brief.ts`): `DesignBriefSchema` (zod) is the contract between the "art director" and the renderer: headline, highlight word, layout, motif, font pairing, and a 4-colour palette. `generateBrief` calls Claude with `client.beta.messages.parse` + `zodOutputFormat` (structured outputs), the `server-side-fallback-2026-07-01` beta with `fallbacks: "default"`, and model `THUMBNAIL_MODEL` (default `claude-opus-5-5`). With no credentials (`ANTHROPIC_API_KEY` or an `ant auth login` profile), with `offline`, or on refusal, it falls back to the deterministic `ruleBasedBrief`. Adding a layout, motif or font pairing means updating the enums here, the rule-based picker, and `template.ts`.
4. **Palette fixes** (`color.ts`): `improvePalette` enforces WCAG contrast for text and vibrancy for the accent. Skipped with `noColorFix`.
5. **Render**: `template.ts` `buildHtml` produces a self-contained HTML page (fonts from `fonts.ts` are inlined as data URIs from `@fontsource` packages, so no network at render time). `render.ts` loads it in a shared headless Chromium (`getBrowser`, close with `closeBrowser`, which tests and scripts must call). PNGs are a screenshot. Animated output pauses all CSS animations and steps `currentTime` frame by frame (deterministic, not screen recorded), then ffmpeg encodes MP4 and a palette-optimised GIF.

Invariants that span files:
- The page must set `window.__thumbReady = true` (end of `template.ts`); `render.ts` waits for it before capturing.
- All animation periods must be `LOOP_SECONDS` (4) or an exact divisor of it so the clip loops seamlessly.
- Output filenames are `<platform>-<style>-<headline-slug>`; `saveResult` also writes a `.json` manifest (via `summary`) with the brief, brief source and colour adjustments.
- The API maps errors whose message starts with `Unknown platform`, `Unknown style` or contains `topic is required` to HTTP 400; anything else is a 500. Keep those messages stable.
- API concurrency is capped by `MAX_CONCURRENT_RENDERS` (default 2); extra requests get 429 with `Retry-After`. Body limit is 15 MB.

## Testing notes

- `test/claude.test.ts` points `ANTHROPIC_BASE_URL` at a local fake Messages API and asserts the request shape (model, `fallbacks`, json_schema output format, beta header). Update it whenever the Claude call changes.
- Pass `offline: true` in tests that render, so they never need a key.

## Versions to keep in sync

The `playwright` npm version must match the `mcr.microsoft.com/playwright:vX-noble` image tag in both `Dockerfile` (`PLAYWRIGHT_VERSION`) and `.github/workflows/ci.yml`. CI runs typecheck + tests in that container, uploads the offline sample gallery, then builds the Docker image and smoke-tests `POST /v1/thumbnails?format=file` for a 1280x720 PNG.
