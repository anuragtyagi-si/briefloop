# BriefLoop

**Messy notes in. Decision-ready brief out. Then it stays alive.**

BriefLoop turns meeting notes, chat logs, transcripts and scattered updates into a structured brief in seconds, and keeps that brief current in a loop:

**Brief → Decisions → Actions → Follow-up → Updated brief**

Built for the Fireworks Ultra-fast Buildathon.

- Live demo (GitHub Pages, local demo mode): https://anuragtyagi-si.github.io/briefloop/
- Submission draft: [SUBMISSION.md](SUBMISSION.md)

## Problem

A meeting ends with a page of half-sentences. Somebody has to work out what was decided, who owes what by when, and what is still at risk. A day later the notes are stale: two tasks are done, one is blocked, a decision was reversed in a chat thread. Summaries are written once and never updated, so nobody trusts them.

## Solution

1. Paste notes, upload a `.txt` or `.md` file, or load a sample.
2. BriefLoop extracts a TL;DR, key points, decisions, action items (owner, due date, priority, status), risks and blockers, open questions and a follow-up message you can send.
3. When something changes, paste the update. BriefLoop writes a new version, matches actions to the previous version and shows what is **new**, **resolved** and **carried forward**, plus which risks cleared and which questions were answered.
4. Copy Markdown, download a `.md` file, print a clean page or share a summary card.

Everything is stored in your browser. There are no accounts.

## How Fireworks is used

Speed is what makes the loop usable: an update should cost seconds, not a coffee break.

- **Five parallel streaming passes.** Summary, decisions and questions, actions, risks, and the follow-up draft are five separate chat-completion calls started at the same time. Each streams into its own section of the page, and the speed panel shows each one finishing.
- **Measured numbers only.** For every pass the server records time to first token, total time, output tokens and tokens per second (from the `usage` block Fireworks returns). When Fireworks includes `perf_metrics` in the response, its own server-side timing is shown too. The panel also shows the summed model time next to the wall time, which is the gain from running in parallel.
- **Model picker.** Settings lists the models configured on the server and accepts any custom model id. Temperature, brief length and tone are sent with every call.
- **Server-side key.** The browser calls `/api/pass`; only the server talks to Fireworks. The key is read from `FIREWORKS_API_KEY` and is never sent to the client.
- **Timeout and fallback per pass.** If one pass fails or exceeds the timeout, only that pass falls back to the local engine. The panel names the pass and the reason, and its numbers are excluded from the Fireworks metrics.

### Local demo mode

With no key, or on a static host, BriefLoop runs a deterministic extractive engine in the browser (`src/lib/demo`). It finds decisions, commitments, owners, dates, risks and questions with rules, and reconciles updates against the previous version. It is labelled "Local demo" everywhere, and the speed panel shows no latency or token numbers for it, because no model was called. The same input always gives the same output.

## Architecture

```
src/app/page.tsx              single page; hash routes (#/, #/new, #/history, #/b/<id>)
src/app/api/status/route.ts   reports whether a key is configured, and the model list
src/app/api/pass/route.ts     one extraction pass: calls Fireworks, streams NDJSON events
src/lib/fireworks/            prompts, model list, stream event types, metric helpers
src/lib/protocol.ts           tagged-line format shared by Fireworks output and the demo engine
src/lib/demo/                 deterministic extractive engine and loop reconciliation
src/lib/generate.ts           runs the five passes in parallel, per-pass fallback, metrics
src/lib/diff.ts               version diff and action loop states (new/resolved/carried)
src/lib/markdown.ts           Markdown export and share summary
src/lib/storage.ts            localStorage persistence, search and filters
src/lib/store.ts              client store, routing, toasts, keyboard commands
src/components/               landing, workspace, brief view, speed panel, history, dialogs
```

Both engines produce the same line format (`ACTION: task | owner | due | priority | status`), so one parser handles streamed model output and demo output, and partial lines render as they arrive.

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Vitest.

## Setup

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # optional: add FIREWORKS_API_KEY for live mode
npm run dev                  # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production server build with the API routes (live mode capable) |
| `npm run build:static` | Static export to `out/` for GitHub Pages (demo mode only) |
| `npm run lint` / `npm run typecheck` / `npm test` | ESLint, TypeScript, unit tests |
| `npm run check` | All of the above plus the production build |
| `npm run e2e -- <url>` | Browser test of the full flow against a running instance (needs Chrome) |

### Environment variables

All are server-side. None is exposed to the browser.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `FIREWORKS_API_KEY` | for live mode | none | Fireworks API key |
| `FIREWORKS_BASE_URL` | no | `https://api.fireworks.ai/inference/v1` | OpenAI-compatible endpoint |
| `FIREWORKS_MODELS` | no | three built-in ids | Comma-separated model ids for the picker |
| `FIREWORKS_DEFAULT_MODEL` | no | first model in the list | Model used until the user picks one |
| `FIREWORKS_TIMEOUT_MS` | no | `20000` | Per-pass timeout before falling back |

The built-in model ids are in `src/lib/fireworks/models.ts`. Check them against the models your Fireworks account can call, and set `FIREWORKS_MODELS` if they differ.

## Deployment

### GitHub Pages (demo mode)

`.github/workflows/pages.yml` runs lint, typecheck and tests, builds the static export with the repository name as `basePath`, and deploys it. GitHub Pages serves files only, so there is no server to hold a key: the site runs in local demo mode, says so in the header, and never calls an API route. No key is embedded in the build.

### Live mode (any Node or serverless host)

Live Fireworks mode needs the server build. Deploy the repository to a host that runs Next.js route handlers (Vercel, Netlify, Render, Fly, a container, or `npm run build && npm start` on a VM) and set `FIREWORKS_API_KEY` in that host's environment. The header badge switches to "Live · Fireworks" when the key is present.

## Testing

- Unit tests (`npm test`): tagged-line parsing, demo extraction on all three samples, loop reconciliation, diff, generation orchestration including fallback.
- Browser test (`scripts/e2e.mjs`): demo → generate → two loop updates → diff → export → upload → validation → history search, filter, rename, delete and undo → settings → 360px overflow → console errors.
- `scripts/mock-fireworks.mjs` is a local stand-in for the Fireworks endpoint used to exercise streaming, metrics, and per-pass failure without a key. It is a test fixture and is never used by the app.

## Keyboard shortcuts

Press `?` in the app. Highlights: `D` run the demo, `N` new brief, `Ctrl/⌘ + Enter` generate or update, `U` write an update, `V` toggle changes, `[` `]` switch versions, `C` copy Markdown, `H` history, `/` search.

## Limits

- Inputs up to 200,000 characters. For live calls, inputs over 48,000 characters are condensed before being sent, and the app says so.
- Up to 50 briefs are kept in localStorage.
- The demo engine is rule-based. It works well on notes with names, dates and explicit decisions, and will miss implied commitments that a model would catch.
