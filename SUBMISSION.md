# Buildathon submission draft: BriefLoop

> Draft for review. **Not submitted.** Deadline: **21 Dec 2026, 10:29 AM IST**.

## Title

BriefLoop

## Tagline

Messy notes in, decision-ready brief out, and it stays current.

## Short description

BriefLoop turns meeting notes, chat logs and transcripts into a structured brief: TL;DR, decisions, action items with owners and dates, risks, open questions and a follow-up message. Then it keeps the brief alive. Paste what happened next and it writes a new version showing which actions are new, resolved or carried forward.

## Full description

Summaries are written once and go stale the same day. BriefLoop treats a brief as a versioned document with a loop: Brief → Decisions → Actions → Follow-up → Updated brief.

- **Input:** paste text, upload `.txt`/`.md`, or load one of three realistic samples (product meeting, incident log, sales call).
- **Brief:** TL;DR, key points, decisions with owner and rationale, action items with owner, due date, priority and status, risks and blockers with severity and mitigation, open questions, and a ready-to-send follow-up message.
- **Loop:** add an update and regenerate. Each version is timestamped. A diff shows added, changed and removed items; actions are tagged new, resolved or carried forward; cleared risks and answered questions are marked.
- **Export:** copy Markdown, download `.md`, print view, share card (text and PNG).
- **History:** saved in the browser with search, filters, rename, and delete with undo.

## Ultra-fast angle

A loop only works if each turn is cheap. BriefLoop splits one brief into **five extraction passes that run as parallel streaming Fireworks calls** and render into their own sections as tokens arrive. The speed panel reports, per pass and overall, **time to first token, total latency and tokens per second**, measured on the real calls, plus the summed model time against wall time to show what parallelism saved.

The numbers are honest by construction: they exist only for passes Fireworks answered. Without a key the app runs a clearly labelled local extractive engine and shows no latency numbers at all. If a live pass times out, that pass alone falls back and is named in the panel.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Fireworks AI chat completions API (streaming, OpenAI-compatible), Vitest, GitHub Actions, GitHub Pages.

## Links

- Repository: https://github.com/anuragtyagi-si/briefloop
- Demo (local demo mode): https://anuragtyagi-si.github.io/briefloop/
- Live-mode deployment: _to add, see checklist_

## 2-minute demo script

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Landing page | "Meetings end with a page of half-sentences. BriefLoop turns that into a brief, and keeps it current." |
| 0:10 | Click **Run the demo** | "This is a real product sync: 450 words of mixed notes. Five Fireworks calls start at once: summary, decisions, actions, risks, follow-up." |
| 0:20 | Point at the speed panel while sections fill | "Each pass streams into its own section. Here is time to first token, total time and tokens per second, measured on these calls." |
| 0:40 | Scroll the brief | "Decisions with who decided and why. Actions with owner, due date, priority, status. Risks, open questions, and a follow-up message ready to send." |
| 1:00 | Click **Use sample update**, then **Update brief to v2** | "Two days later a status thread arrives. I paste it in." |
| 1:10 | Point at the change bar and badges | "Version 2. Three actions resolved, two new, the rest carried forward. One risk cleared, a new one appeared, and a question was answered." |
| 1:30 | Toggle **Show changes**, click v1 in version history | "Every version is kept with its timestamp, so you can see how the plan moved." |
| 1:40 | **Copy Markdown**, then **Share card** | "Export as Markdown, print it, or drop this card into chat." |
| 1:50 | Open **History**, then Settings | "Briefs stay in the browser. Model, temperature, length and tone are in settings. With no key it runs a labelled local engine, so anyone can try every flow." |

Record the demo on a live-mode deployment so the speed panel shows real Fireworks numbers.

## Checklist before submitting

- [ ] Create a Fireworks API key and confirm the three model ids in `src/lib/fireworks/models.ts` are callable from the account (or set `FIREWORKS_MODELS`).
- [ ] Deploy the server build to a free Node/serverless host with `FIREWORKS_API_KEY` set; confirm the header shows "Live · Fireworks".
- [ ] Run all three samples and one loop update in live mode; check the output quality and the speed numbers.
- [ ] Add the live-mode URL to this file and the README.
- [ ] Record the 2-minute video in live mode.
- [ ] Review title, tagline and description above.
- [ ] Confirm the repository is public and the Pages demo loads.
- [ ] Submit on the buildathon page before **21 Dec 2026, 10:29 AM IST**.
