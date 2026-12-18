import { diffBriefs, summarizeActionLoop } from "./diff";
import { labelForModel } from "./fireworks/models";
import { formatDateTime, slugify } from "./text";
import type { ActionStatus, Brief, BriefVersion, RunMetrics } from "./types";

export const STATUS_LABELS: Record<ActionStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
};

function cell(value: string): string {
  return (value || "—").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
}

/** Honest one-line provenance for a version: which engine actually produced it. */
export function describeEngine(metrics: RunMetrics): string {
  const live = metrics.passes.filter((p) => p.engine === "fireworks").length;
  const total = metrics.passes.length;
  if (live === 0) return "Local demo engine (deterministic extraction, no model call)";
  const model = labelForModel(metrics.model ?? "");
  if (live === total) return `Fireworks AI · ${model}`;
  return `Fireworks AI · ${model} (${live}/${total} passes; the rest fell back to the local demo engine)`;
}

export function briefToMarkdown(brief: Brief, version: BriefVersion, previous?: BriefVersion): string {
  const c = version.content;
  const out: string[] = [];
  out.push(`# ${c.title || brief.title}`, "");
  out.push(`_Brief v${version.number} · ${formatDateTime(version.createdAt)} · ${describeEngine(version.metrics)}_`, "");

  if (c.tldr) out.push("## TL;DR", "", c.tldr, "");
  if (previous) {
    const diff = diffBriefs(previous.content, c);
    out.push(`## What changed since v${previous.number}`, "");
    out.push(`- Actions: ${summarizeActionLoop(diff.actionSummary)}`);
    for (const d of diff.decisions) if (d.kind === "added" && d.after) out.push(`- New decision: ${d.after.text}`);
    for (const r of diff.risks) {
      if (r.kind === "added" && r.after) out.push(`- New ${r.after.kind}: ${r.after.text}`);
      if (r.kind === "removed" && r.before) out.push(`- Cleared ${r.before.kind}: ${r.before.text}`);
    }
    for (const q of diff.questions) if (q.kind === "removed" && q.before) out.push(`- Answered: ${q.before.text}`);
    out.push("");
  }
  if (c.keyPoints.length) out.push("## Key points", "", ...c.keyPoints.map((p) => `- ${p}`), "");
  if (c.decisions.length) {
    out.push("## Decisions", "");
    for (const d of c.decisions) {
      const meta = [d.owner && `owner: ${d.owner}`, d.rationale && `why: ${d.rationale}`].filter(Boolean).join("; ");
      out.push(`- ${d.text}${meta ? ` _(${meta})_` : ""}`);
    }
    out.push("");
  }
  if (c.actions.length) {
    out.push("## Action items", "", "| Status | Task | Owner | Due | Priority |", "| --- | --- | --- | --- | --- |");
    for (const a of c.actions) {
      out.push(`| ${STATUS_LABELS[a.status]} | ${cell(a.task)} | ${cell(a.owner)} | ${cell(a.due)} | ${a.priority} |`);
    }
    out.push("");
  }
  if (c.risks.length) {
    out.push("## Risks and blockers", "");
    for (const r of c.risks) {
      out.push(`- **${r.kind === "blocker" ? "Blocker" : "Risk"} (${r.severity})**: ${r.text}${r.mitigation ? ` Mitigation: ${r.mitigation}` : ""}`);
    }
    out.push("");
  }
  if (c.questions.length) {
    out.push("## Open questions", "");
    for (const q of c.questions) out.push(`- ${q.text}${q.owner ? ` _(${q.owner})_` : ""}`);
    out.push("");
  }
  if (c.followUp) {
    out.push("## Follow-up message draft", "", ...c.followUp.split("\n").map((line) => (line ? `> ${line}` : ">")), "");
  }
  out.push("---", "Generated with BriefLoop.");
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

/** Short plain-text summary sized for a chat message or social post. */
export function shareSummary(brief: Brief, version: BriefVersion): string {
  const c = version.content;
  const open = c.actions.filter((a) => a.status !== "done");
  const lines = [`${c.title || brief.title} (brief v${version.number})`, "", c.tldr];
  if (c.decisions.length) lines.push("", "Decisions:", ...c.decisions.slice(0, 3).map((d) => `• ${d.text}`));
  if (open.length) {
    lines.push("", "Next up:", ...open.slice(0, 3).map((a) => `• ${a.owner ? `${a.owner}: ` : ""}${a.task}${a.due ? ` (${a.due})` : ""}`));
  }
  const top = c.risks[0];
  if (top) lines.push("", `Watch: ${top.text}`);
  return lines.join("\n").trim();
}

export function exportFilename(brief: Brief, version: BriefVersion): string {
  return `${slugify(version.content.title || brief.title) || "brief"}-v${version.number}.md`;
}
