"use client";

import { describeEngine, shareSummary } from "@/lib/markdown";
import { toast } from "@/lib/store";
import { formatDateTime, slugify } from "@/lib/text";
import type { Brief, BriefVersion } from "@/lib/types";
import { Button, copyText, downloadFile, Logo, Modal } from "./ui";

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  else if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last.replace(/[\s.,;:]+$/, "")}…`;
  }
  return lines;
}

function cardStats(version: BriefVersion) {
  const c = version.content;
  return [
    { label: "Decisions", value: c.decisions.length },
    { label: "Open actions", value: c.actions.filter((a) => a.status !== "done").length },
    { label: "Risks", value: c.risks.length },
    { label: "Open questions", value: c.questions.length },
  ];
}

async function renderPng(brief: Brief, version: BriefVersion): Promise<Blob | null> {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  ctx.fillStyle = "#090a0c";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 0, 0, W / 2, 0, 700);
  glow.addColorStop(0, "rgba(200,245,96,0.14)");
  glow.addColorStop(1, "rgba(200,245,96,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#343a44";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  ctx.fillStyle = "#c8f560";
  ctx.beginPath();
  ctx.roundRect(64, 56, 40, 40, 11);
  ctx.fill();
  ctx.fillStyle = "#eceef1";
  ctx.font = `600 28px ${font}`;
  ctx.textBaseline = "middle";
  ctx.fillText("BriefLoop", 118, 77);
  ctx.fillStyle = "#a3abb7";
  ctx.font = `400 22px ${font}`;
  const meta = `Brief v${version.number} · ${formatDateTime(version.createdAt)}`;
  ctx.fillText(meta, W - 64 - ctx.measureText(meta).width, 77);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#eceef1";
  ctx.font = `600 52px ${font}`;
  let y = 190;
  for (const line of wrapLines(ctx, version.content.title || brief.title, W - 128, 2)) {
    ctx.fillText(line, 64, y);
    y += 64;
  }
  ctx.fillStyle = "#a3abb7";
  ctx.font = `400 28px ${font}`;
  y += 4;
  for (const line of wrapLines(ctx, version.content.tldr, W - 128, 4)) {
    ctx.fillText(line, 64, y);
    y += 40;
  }

  const stats = cardStats(version);
  const boxW = (W - 128 - 3 * 20) / 4;
  stats.forEach((stat, i) => {
    const x = 64 + i * (boxW + 20);
    ctx.fillStyle = "#16191e";
    ctx.beginPath();
    ctx.roundRect(x, H - 176, boxW, 112, 16);
    ctx.fill();
    ctx.fillStyle = "#c8f560";
    ctx.font = `600 44px ${font}`;
    ctx.fillText(String(stat.value), x + 24, H - 110);
    ctx.fillStyle = "#a3abb7";
    ctx.font = `400 20px ${font}`;
    ctx.fillText(stat.label, x + 24, H - 82);
  });
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export function ShareCardDialog({ brief, version, onClose }: { brief: Brief; version: BriefVersion; onClose: () => void }) {
  const c = version.content;
  const summary = shareSummary(brief, version);
  return (
    <Modal
      wide
      title="Share-ready summary"
      description="A compact card for a chat message or a slide. Copy the text or download the image."
      onClose={onClose}
      footer={
        <>
          <Button
            icon="download"
            onClick={async () => {
              const blob = await renderPng(brief, version);
              if (!blob) return toast("Could not render the image in this browser.", "error");
              downloadFile(`${slugify(c.title || brief.title) || "brief"}-v${version.number}-card.png`, blob);
              toast("Card image downloaded", "success");
            }}
          >
            Download PNG
          </Button>
          <Button
            variant="primary"
            icon="copy"
            onClick={async () => {
              const ok = await copyText(summary);
              toast(ok ? "Summary copied" : "Copy failed. Select the text and copy it manually.", ok ? "success" : "error");
            }}
          >
            Copy summary
          </Button>
        </>
      }
    >
      <div className="overflow-hidden rounded-xl border border-line-strong bg-ink">
        <div className="relative p-5">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(200,245,96,0.12),transparent)]" aria-hidden="true" />
          <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <Logo className="text-sm text-fg" />
            <span>
              Brief v{version.number} · {formatDateTime(version.createdAt)}
            </span>
          </div>
          <h3 className="wrap-anywhere relative mt-4 text-xl font-semibold leading-snug">{c.title || brief.title}</h3>
          <p className="wrap-anywhere relative mt-2 text-sm leading-relaxed text-muted">{c.tldr}</p>
          <dl className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {cardStats(version).map((s) => (
              <div key={s.label} className="rounded-lg bg-raised px-3 py-2">
                <dd className="font-mono text-xl font-semibold text-accent">{s.value}</dd>
                <dt className="text-[11px] text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
          <p className="relative mt-3 text-[11px] text-faint">{describeEngine(version.metrics)}</p>
        </div>
      </div>
      <label className="mt-4 block text-xs font-medium uppercase tracking-wider text-faint" htmlFor="share-text">
        Text version
      </label>
      <textarea id="share-text" readOnly value={summary} rows={8} className="scroll-thin mt-1.5 w-full resize-none rounded-lg border border-line bg-ink p-3 font-mono text-xs leading-relaxed text-muted outline-none focus:border-faint" />
    </Modal>
  );
}
