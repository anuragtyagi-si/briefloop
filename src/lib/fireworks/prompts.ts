import { serializePass } from "../protocol";
import { condenseForModel } from "../text";
import type { BriefLength, GenerationInput, PassId, Tone } from "../types";

const LENGTH_RULES: Record<BriefLength, { items: string; tldr: string; maxTokens: number }> = {
  short: { items: "at most 3 items per tag", tldr: "1 sentence", maxTokens: 500 },
  standard: { items: "at most 6 items per tag", tldr: "2 sentences", maxTokens: 900 },
  detailed: { items: "at most 10 items per tag", tldr: "3 sentences", maxTokens: 1500 },
};

const TONE_RULES: Record<Tone, string> = {
  crisp: "Write tersely and plainly. No filler.",
  executive: "Write for a busy executive: lead with outcome and impact, quantify where the source does.",
  friendly: "Write in a warm, collegial voice while staying specific.",
};

const FORMATS: Record<PassId, string> = {
  summary: `Output exactly these line types, one per line:
TITLE: <short title, max 8 words>
TLDR: <the bottom line>
POINT: <one key point>
Emit one TITLE, one TLDR, then POINT lines.`,
  decisions: `Output exactly these line types, one per line:
DECISION: <what was decided> | <who decided, or -> | <why, or ->
QUESTION: <open, unanswered question> | <who should answer, or ->
Only include decisions that were actually made and questions that are still open.`,
  actions: `Output exactly this line type, one per line:
ACTION: <task, starting with a verb> | <owner, or -> | <due date as written, or -> | <high|medium|low> | <open|in_progress|blocked|done>`,
  risks: `Output exactly these line types, one per line:
RISK: <risk> | <high|medium|low> | <mitigation, or ->
BLOCKER: <something currently blocking progress> | <high|medium|low> | <what would unblock it, or ->`,
  followup: `Write a ready-to-send follow-up message as plain text. First line "Subject: ...", then a short body with decisions, owners with due dates, and open questions. No markdown headings.`,
};

const LOOP_RULES: Record<PassId, string> = {
  summary: "This is an update to an existing brief. Lead the TLDR with what changed, then keep the most important earlier context.",
  decisions: "Return the full updated list: keep earlier decisions that still stand, add new ones, and drop questions the update answers.",
  actions:
    "Return the full updated list. Keep the exact task wording of earlier actions so they can be tracked, update their status from the update (done, blocked, in_progress), and add new actions.",
  risks: "Return the full updated list: drop risks the update resolves, keep the rest, add new ones.",
  followup: "This message goes out after the update. Start with what changed since the last brief, then what is still open.",
};

export interface PassPrompt {
  system: string;
  user: string;
  maxTokens: number;
  condensed: boolean;
}

export function buildPassPrompt(pass: PassId, input: GenerationInput): PassPrompt {
  const length = LENGTH_RULES[input.length];
  const isLoop = Boolean(input.update && input.previous);
  const system = [
    "You are BriefLoop, an extraction engine that turns messy notes into a decision-ready brief.",
    "Use only facts stated in the input. Never invent owners, dates or numbers; use - when unknown.",
    FORMATS[pass],
    pass === "followup" ? "" : `Limits: ${length.items}${pass === "summary" ? `; TLDR is ${length.tldr}` : ""}.`,
    pass === "followup" ? "" : "No preamble, no markdown, no blank lines, no commentary. Fields are separated by ' | '.",
    TONE_RULES[input.tone],
    isLoop ? LOOP_RULES[pass] : "",
  ]
    .filter(Boolean)
    .join("\n");

  const source = condenseForModel(input.source, isLoop ? 16_000 : undefined);
  const parts = [`<source>\n${source.text}\n</source>`];
  if (isLoop && input.previous && input.update) {
    const prev = pass === "followup" ? (["summary", "decisions", "actions", "risks"] as PassId[]).map((p) => serializePass(p, input.previous!)).join("\n") : serializePass(pass, input.previous);
    parts.push(`<previous_brief version="${input.versionNumber - 1}">\n${prev}\n</previous_brief>`);
    parts.push(`<update>\n${condenseForModel(input.update, 16_000).text}\n</update>`);
  }
  return { system, user: parts.join("\n\n"), maxTokens: length.maxTokens, condensed: source.condensed };
}
