/**
 * The "tagged lines" wire format.
 *
 * Every extraction pass streams plain lines such as
 *   ACTION: Draft the rollback runbook | Marcus | Thursday | high | open
 * instead of JSON. A line is usable the moment it arrives, so the UI can render items
 * while the model is still generating, and a truncated stream still yields a valid brief.
 * The local demo engine emits exactly the same format, so both engines share one parser.
 */
import type {
  ActionItem,
  ActionStatus,
  BriefContent,
  Decision,
  PassId,
  Priority,
  Question,
  Risk,
  Severity,
} from "./types";
import { hashId } from "./text";

export const PASS_LABELS: Record<PassId, string> = {
  summary: "Summary",
  decisions: "Decisions",
  actions: "Actions",
  risks: "Risks",
  followup: "Follow-up",
};

export const PASS_DESCRIPTIONS: Record<PassId, string> = {
  summary: "Title, TL;DR and key points",
  decisions: "Decisions and open questions",
  actions: "Owners, due dates, priority, status",
  risks: "Risks and blockers",
  followup: "Follow-up message draft",
};

export type PassContent = Partial<BriefContent>;

const EMPTY_WORDS = /^(?:-+|—|–|n\/?a|none|null|nil|tbd|unknown|unassigned|not specified|no owner|no due date|\?)$/i;

function cleanField(value: string | undefined): string {
  const v = (value ?? "")
    .trim()
    .replace(/^\*+|\*+$/g, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
  return EMPTY_WORDS.test(v) ? "" : v;
}

export function normalizePriority(value: string | undefined): Priority {
  const v = (value ?? "").toLowerCase();
  if (/high|urgent|critical|p0|p1|asap/.test(v)) return "high";
  if (/low|minor|p3|p4|nice/.test(v)) return "low";
  return "medium";
}

export function normalizeStatus(value: string | undefined): ActionStatus {
  const v = (value ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if (/done|complete|closed|resolved|shipped|finished/.test(v)) return "done";
  if (/block|stuck|waiting/.test(v)) return "blocked";
  if (/progress|started|doing|wip|underway|ongoing/.test(v)) return "in_progress";
  return "open";
}

export function normalizeSeverity(value: string | undefined): Severity {
  const v = (value ?? "").toLowerCase();
  if (/high|critical|severe|major/.test(v)) return "high";
  if (/low|minor/.test(v)) return "low";
  return "medium";
}

/** Removes reasoning blocks and code fences that some models wrap around their answer. */
export function stripModelNoise(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/i, "")
    .replace(/^```[a-z]*\s*$/gim, "");
}

const TAG_RE = /^\s*(?:[-*•>]+\s*|\d+[.)]\s*)?\**\s*(TITLE|TL;?DR|SUMMARY|POINT|KEY POINT|DECISION|QUESTION|OPEN QUESTION|ACTION|ACTION ITEM|RISK|BLOCKER)\s*\**\s*[:：-]\s*\**\s*(.*)$/i;

function splitFields(body: string): string[] {
  return body.split(/\s*\|\s*/).map((part) => part.trim());
}

function uniqueId(prefix: string, text: string, seen: Set<string>): string {
  const base = `${prefix}_${hashId(text.toLowerCase().replace(/\s+/g, " ").trim())}`;
  let id = base;
  let n = 2;
  while (seen.has(id)) id = `${base}_${n++}`;
  seen.add(id);
  return id;
}

/**
 * Parses the output of one pass. Safe to call on a partial stream: unknown lines are
 * ignored and missing fields fall back to defaults.
 */
export function parsePass(pass: PassId, raw: string): PassContent {
  const text = stripModelNoise(raw);
  if (pass === "followup") {
    return { followUp: text.replace(/^\s*(?:FOLLOW[- ]?UP|MESSAGE)\s*:\s*/i, "").trim() };
  }

  const seen = new Set<string>();
  const out: PassContent = {};
  const keyPoints: string[] = [];
  const decisions: Decision[] = [];
  const questions: Question[] = [];
  const actions: ActionItem[] = [];
  const risks: Risk[] = [];

  for (const line of text.split("\n")) {
    const match = TAG_RE.exec(line);
    if (!match) continue;
    const tag = match[1].toUpperCase().replace(";", "");
    const body = match[2].trim();
    if (!body) continue;
    const fields = splitFields(body);
    const head = cleanField(fields[0]);
    if (!head) continue;

    switch (tag) {
      case "TITLE":
        out.title = head;
        break;
      case "TLDR":
      case "SUMMARY":
        out.tldr = cleanField(body);
        break;
      case "POINT":
      case "KEY POINT":
        keyPoints.push(cleanField(body));
        break;
      case "DECISION":
        decisions.push({
          id: uniqueId("d", head, seen),
          text: head,
          owner: cleanField(fields[1]),
          rationale: cleanField(fields.slice(2).join(" | ")),
        });
        break;
      case "QUESTION":
      case "OPEN QUESTION":
        questions.push({ id: uniqueId("q", head, seen), text: head, owner: cleanField(fields[1]) });
        break;
      case "ACTION":
      case "ACTION ITEM":
        actions.push({
          id: uniqueId("a", head, seen),
          task: head,
          owner: cleanField(fields[1]),
          due: cleanField(fields[2]),
          priority: normalizePriority(fields[3]),
          status: normalizeStatus(fields[4]),
        });
        break;
      case "RISK":
      case "BLOCKER":
        risks.push({
          id: uniqueId("r", head, seen),
          text: head,
          severity: tag === "BLOCKER" && !fields[1] ? "high" : normalizeSeverity(fields[1]),
          mitigation: cleanField(fields.slice(2).join(" | ")),
          kind: tag === "BLOCKER" ? "blocker" : "risk",
        });
        break;
    }
  }

  if (pass === "summary") {
    if (keyPoints.length) out.keyPoints = keyPoints;
    return { title: out.title, tldr: out.tldr, keyPoints: out.keyPoints };
  }
  if (pass === "decisions") return { decisions, questions };
  if (pass === "actions") return { actions };
  return { risks };
}

function field(value: string): string {
  return value.replace(/\s*\|\s*/g, " / ").replace(/\s*\n\s*/g, " ").trim();
}

/** Serializes one pass of a brief back into tagged lines (inverse of parsePass). */
export function serializePass(pass: PassId, content: BriefContent): string {
  const lines: string[] = [];
  switch (pass) {
    case "summary":
      if (content.title) lines.push(`TITLE: ${field(content.title)}`);
      if (content.tldr) lines.push(`TLDR: ${field(content.tldr)}`);
      for (const point of content.keyPoints) lines.push(`POINT: ${field(point)}`);
      break;
    case "decisions":
      for (const d of content.decisions) {
        lines.push(`DECISION: ${field(d.text)} | ${field(d.owner) || "-"} | ${field(d.rationale) || "-"}`);
      }
      for (const q of content.questions) lines.push(`QUESTION: ${field(q.text)} | ${field(q.owner) || "-"}`);
      break;
    case "actions":
      for (const a of content.actions) {
        lines.push(
          `ACTION: ${field(a.task)} | ${field(a.owner) || "-"} | ${field(a.due) || "-"} | ${a.priority} | ${a.status}`,
        );
      }
      break;
    case "risks":
      for (const r of content.risks) {
        lines.push(
          `${r.kind === "blocker" ? "BLOCKER" : "RISK"}: ${field(r.text)} | ${r.severity} | ${field(r.mitigation) || "-"}`,
        );
      }
      break;
    case "followup":
      return content.followUp.trim();
  }
  return lines.join("\n");
}

/** Merges the per-pass results into one brief. */
export function mergePasses(parts: Partial<Record<PassId, PassContent>>, fallbackTitle: string): BriefContent {
  return {
    title: parts.summary?.title || fallbackTitle,
    tldr: parts.summary?.tldr ?? "",
    keyPoints: parts.summary?.keyPoints ?? [],
    decisions: parts.decisions?.decisions ?? [],
    questions: parts.decisions?.questions ?? [],
    actions: parts.actions?.actions ?? [],
    risks: parts.risks?.risks ?? [],
    followUp: parts.followup?.followUp ?? "",
  };
}
