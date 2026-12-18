/**
 * Local demo engine.
 *
 * A deterministic, extractive stand-in used when the server has no Fireworks API key
 * (or when a live call fails). It never calls a model: it classifies sentences with
 * rules and reuses the source wording. Its output is always labelled "Local demo".
 */
import type {
  ActionItem,
  BriefContent,
  BriefLength,
  Decision,
  GenerationInput,
  PassId,
  Question,
  Risk,
  Tone,
} from "../types";
import {
  capitalize,
  clip,
  ensurePeriod,
  hashId,
  inferTitle,
  overlap,
  sharedTokens,
  similarity,
  tokenize,
} from "../text";
import { serializePass } from "../protocol";
import {
  BLOCKED_RE,
  cleanDecision,
  cleanQuestion,
  cleanRisk,
  cleanTask,
  detectPriority,
  detectSeverity,
  detectStatus,
  DONE_RE,
  extractDue,
  extractMitigation,
  extractRationale,
  IN_PROGRESS_RE,
  PARTIAL_RE,
  RESOLVED_RE,
  UNBLOCKED_RE,
} from "./fields";
import { classify, matchCommitment, matchLooseAction, parseUnits, type Category, type Unit } from "./units";

interface Limits {
  points: number;
  decisions: number;
  actions: number;
  risks: number;
  questions: number;
  tldrSentences: number;
}

const LIMITS: Record<BriefLength, Limits> = {
  short: { points: 3, decisions: 4, actions: 6, risks: 3, questions: 3, tldrSentences: 1 },
  standard: { points: 5, decisions: 6, actions: 9, risks: 5, questions: 5, tldrSentences: 2 },
  detailed: { points: 8, decisions: 10, actions: 14, risks: 8, questions: 8, tldrSentences: 3 },
};

interface Extraction {
  units: Unit[];
  categories: Array<Category | null>;
  decisions: Decision[];
  actions: ActionItem[];
  /** Index of the unit each action came from. */
  actionUnits: number[];
  risks: Risk[];
  questions: Question[];
  /** Candidate key points, best first. */
  rankedPoints: string[];
  /** Candidate key points in source order. */
  orderedPoints: Array<{ text: string; score: number }>;
}

function makeId(prefix: string, text: string, seen: Set<string>): string {
  const base = `${prefix}_${hashId(text.toLowerCase().replace(/\s+/g, " ").trim())}`;
  let id = base;
  let n = 2;
  while (seen.has(id)) id = `${base}_${n++}`;
  seen.add(id);
  return id;
}

function isDuplicate(text: string, existing: string[]): boolean {
  return existing.some((other) => similarity(text, other) >= 0.8);
}

function buildAction(unit: Unit): Omit<ActionItem, "id"> | null {
  const text = unit.text.trim();
  const owned = matchCommitment(unit) ?? matchLooseAction(unit);
  let owner = owned?.owner ?? "";
  let task = owned?.task ?? text;

  if (!owned) {
    // Labelled or section actions written as "Write the runbook (Marcus)" / "… — Marcus".
    const trailing = /\s*(?:\(|—\s*|–\s*|-\s+|owner:\s*|@)([A-Z][A-Za-z'-]+)\)?\.?$/.exec(task);
    if (trailing) {
      owner = trailing[1];
      task = task.slice(0, trailing.index);
    } else if (unit.speaker && /\b(?:I|me|my)\b/.test(task)) {
      owner = unit.speaker;
    }
  }

  const { due, rest } = extractDue(task);
  const cleaned = cleanTask(rest);
  if (cleaned.split(/\s+/).length < 2) return null;
  return {
    task: cleaned,
    owner,
    due,
    priority: detectPriority(text),
    status: detectStatus(text, unit.checked),
  };
}

function extract(source: string): Extraction {
  const units = parseUnits(source);
  const categories = units.map(classify);
  const seen = new Set<string>();

  const decisions: Decision[] = [];
  const actions: ActionItem[] = [];
  const actionUnits: number[] = [];
  const risks: Risk[] = [];
  const questions: Question[] = [];

  // Term frequencies drive key-point scoring.
  const frequency = new Map<string, number>();
  for (const unit of units) for (const token of new Set(tokenize(unit.text))) frequency.set(token, (frequency.get(token) ?? 0) + 1);

  const pointCandidates: Array<{ text: string; score: number; index: number }> = [];

  units.forEach((unit, i) => {
    const category = categories[i];
    const text = unit.text.trim();
    if (!category) return;

    if (category === "action") {
      const action = buildAction(unit);
      if (action && !isDuplicate(action.task, actions.map((a) => a.task))) {
        actions.push({ id: makeId("a", action.task, seen), ...action });
        actionUnits.push(i);
      }
      return;
    }

    if (category === "decision") {
      const { text: main, rationale } = extractRationale(cleanDecision(text));
      const cleaned = capitalize(main);
      if (cleaned.split(/\s+/).length >= 3 && !isDuplicate(cleaned, decisions.map((d) => d.text))) {
        decisions.push({ id: makeId("d", cleaned, seen), text: cleaned, owner: unit.speaker, rationale });
      }
      return;
    }

    if (category === "question") {
      const cleaned = cleanQuestion(text);
      if (cleaned.split(/\s+/).length >= 3 && !isDuplicate(cleaned, questions.map((q) => q.text))) {
        questions.push({ id: makeId("q", cleaned, seen), text: cleaned, owner: unit.speaker });
      }
      return;
    }

    if (category === "risk") {
      // Consecutive risk sentences on the same line describe one risk.
      const previous = units[i - 1];
      const last = risks[risks.length - 1];
      if (last && previous && previous.line === unit.line && categories[i - 1] === "risk" && last.text.length < 200) {
        last.text = `${ensurePeriod(last.text)} ${cleanRisk(text)}`;
        if (detectSeverity(text) === "high") last.severity = "high";
        return;
      }
      const { text: main, mitigation } = extractMitigation(cleanRisk(text));
      const cleaned = capitalize(main);
      if (cleaned.split(/\s+/).length >= 4 && !isDuplicate(cleaned, risks.map((r) => r.text))) {
        risks.push({
          id: makeId("r", cleaned, seen),
          text: cleaned,
          severity: detectSeverity(text),
          mitigation,
          kind: /\b(?:blocker|blocked|waiting on|can't proceed|cannot proceed)\b/i.test(text) ? "blocker" : "risk",
        });
      }
      return;
    }

    // Key-point candidate.
    const words = text.split(/\s+/).length;
    if (words < 7 || words > 48) return;
    const tokens = [...new Set(tokenize(text))];
    if (tokens.length < 4) return;
    const base = tokens.reduce((sum, token) => sum + Math.min(frequency.get(token) ?? 0, 6), 0) / Math.pow(tokens.length, 0.6);
    const numberBoost = /\d/.test(text) ? 1.6 : 0;
    const leadBoost = i < Math.max(4, units.length * 0.15) ? 1.2 : 0;
    pointCandidates.push({ text: ensurePeriod(capitalize(text)), score: base + numberBoost + leadBoost, index: i });
  });

  const dedupedPoints: typeof pointCandidates = [];
  for (const candidate of [...pointCandidates].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (!dedupedPoints.some((p) => similarity(p.text, candidate.text) >= 0.6)) dedupedPoints.push(candidate);
  }

  return {
    units,
    categories,
    decisions,
    actions,
    actionUnits,
    risks,
    questions,
    rankedPoints: dedupedPoints.map((p) => p.text),
    orderedPoints: [...dedupedPoints].sort((a, b) => a.index - b.index).map((p) => ({ text: p.text, score: p.score })),
  };
}

function pickPoints(extraction: Extraction, count: number): string[] {
  const chosen = new Set(extraction.rankedPoints.slice(0, count));
  const points = extraction.orderedPoints.filter((p) => chosen.has(p.text)).map((p) => clip(p.text, 240));
  if (points.length >= Math.min(count, 2)) return points;
  // Sparse input: fall back to decisions so the section is never empty when there is signal.
  for (const d of extraction.decisions) {
    if (points.length >= count) break;
    points.push(ensurePeriod(clip(d.text, 240)));
  }
  return points;
}

function tonePrefix(tone: Tone): string {
  return tone === "executive" ? "Bottom line: " : "";
}

function buildTldr(lead: string, decisions: Decision[], risks: Risk[], actions: ActionItem[], limits: Limits, tone: Tone): string {
  const sentences: string[] = [];
  if (lead) sentences.push(ensurePeriod(clip(lead, 220)));
  if (decisions[0]) sentences.push(ensurePeriod(`Key decision: ${clip(decisions[0].text, 180)}`));
  const topRisk = risks.find((r) => r.severity === "high") ?? risks[0];
  if (topRisk) sentences.push(ensurePeriod(`Main risk: ${clip(topRisk.text, 180)}`));
  if (!sentences.length && actions[0]) sentences.push(ensurePeriod(`Next step: ${actions[0].task}`));
  const picked = sentences.slice(0, limits.tldrSentences);
  if (!picked.length) return "";
  return tonePrefix(tone) + picked.join(" ");
}

interface LoopDelta {
  closed: ActionItem[];
  blocked: ActionItem[];
  added: ActionItem[];
  newDecisions: Decision[];
  resolvedRisks: Risk[];
  newRisks: Risk[];
  answered: Question[];
}

const EMPTY_DELTA: LoopDelta = { closed: [], blocked: [], added: [], newDecisions: [], resolvedRisks: [], newRisks: [], answered: [] };

/** Overlap with the first few content words of a task, where its verb and object live. */
function headOverlap(task: string, target: string): number {
  const head = [...new Set(tokenize(task))].slice(0, 5);
  const other = new Set(tokenize(target));
  if (!head.length || !other.size) return 0;
  return head.filter((t) => other.has(t)).length / Math.min(head.length, other.size);
}

function bestMatch<T>(items: T[], text: (item: T) => string, target: string, bonus: (item: T) => number): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  for (const item of items) {
    if (sharedTokens(text(item), target) < 2) continue;
    const score = Math.max(overlap(text(item), target), headOverlap(text(item), target)) + bonus(item);
    if (!best || score > best.score) best = { item, score };
  }
  return best;
}

function formatActionLine(a: ActionItem): string {
  const who = a.owner || "Unassigned";
  const due = a.due ? ` (due ${a.due})` : "";
  return `• ${who}: ${a.task}${due}`;
}

function buildFollowUp(content: BriefContent, input: GenerationInput, delta: LoopDelta): string {
  const { tone, versionNumber } = input;
  const isUpdate = versionNumber > 1;
  const lines: string[] = [];
  lines.push(`Subject: ${isUpdate ? "Update" : "Recap"}: ${content.title} (brief v${versionNumber})`, "");
  lines.push(tone === "friendly" ? "Hi all, thanks for the time on this!" : tone === "executive" ? "Team," : "Hi team,", "");
  if (content.tldr) lines.push(content.tldr.replace(/^Bottom line: /, "Bottom line: "), "");

  if (isUpdate) {
    const changes: string[] = [];
    for (const a of delta.closed) changes.push(`• Done: ${a.task}${a.owner ? ` (${a.owner})` : ""}`);
    for (const a of delta.blocked) changes.push(`• Blocked: ${a.task}${a.owner ? ` (${a.owner})` : ""}`);
    for (const r of delta.resolvedRisks) changes.push(`• Risk cleared: ${r.text}`);
    for (const q of delta.answered) changes.push(`• Answered: ${q.text}`);
    for (const d of delta.newDecisions) changes.push(`• New decision: ${d.text}`);
    if (changes.length) lines.push("What changed since the last brief", ...changes, "");
  } else if (content.decisions.length) {
    lines.push("Decisions", ...content.decisions.map((d) => `• ${d.text}`), "");
  }

  const open = content.actions.filter((a) => a.status !== "done");
  if (open.length) lines.push(isUpdate ? "Still open" : "Action items", ...open.map(formatActionLine), "");

  const risks = content.risks.filter((r) => r.severity !== "low").slice(0, 4);
  if (risks.length) lines.push("Risks to watch", ...risks.map((r) => `• ${r.text}`), "");
  if (content.questions.length) lines.push("Open questions", ...content.questions.slice(0, 4).map((q) => `• ${q.text}`), "");

  lines.push(
    tone === "friendly"
      ? "Shout if I missed or misread anything, happy to fix it. Thanks!"
      : tone === "executive"
        ? "Flag corrections or blockers by EOD; otherwise this stands as the plan of record."
        : "Reply with corrections by EOD, otherwise I will treat this as agreed.",
  );
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function initialBrief(input: GenerationInput): BriefContent {
  const limits = LIMITS[input.length];
  const extraction = extract(input.source);
  const points = pickPoints(extraction, limits.points);
  const content: BriefContent = {
    title: inferTitle(input.source),
    tldr: buildTldr(extraction.rankedPoints[0] ?? points[0] ?? "", extraction.decisions, extraction.risks, extraction.actions, limits, input.tone),
    keyPoints: points,
    decisions: extraction.decisions.slice(0, limits.decisions),
    questions: extraction.questions.slice(0, limits.questions),
    actions: extraction.actions.slice(0, limits.actions),
    risks: [...extraction.risks]
      .sort((a, b) => Number(b.severity === "high") - Number(a.severity === "high"))
      .slice(0, limits.risks),
    followUp: "",
  };
  content.followUp = buildFollowUp(content, input, EMPTY_DELTA);
  return content;
}

function updatedBrief(input: GenerationInput, previous: BriefContent): BriefContent {
  const limits = LIMITS[input.length];
  const update = extract(input.update ?? "");
  const seen = new Set<string>([
    ...previous.actions.map((a) => a.id),
    ...previous.decisions.map((d) => d.id),
    ...previous.risks.map((r) => r.id),
    ...previous.questions.map((q) => q.id),
  ]);

  const actions = previous.actions.map((a) => ({ ...a }));
  const delta: LoopDelta = { closed: [], blocked: [], added: [], newDecisions: [], resolvedRisks: [], newRisks: [], answered: [] };
  const consumed = new Set<number>();

  // 1. Status changes for carried-forward actions.
  update.units.forEach((unit, i) => {
    const text = unit.text;
    if (text.trim().endsWith("?")) return;
    const blocked = BLOCKED_RE.test(text);
    const unblocked = UNBLOCKED_RE.test(text);
    const partial = PARTIAL_RE.test(text);
    const finished = !blocked && !unblocked && (DONE_RE.test(text) || /^[A-Z][a-z]+(?:-[a-z]+)?ed\b/.test(text.trim()));
    const done = finished && !partial;
    const progress = !blocked && !done && (unblocked || (finished && partial) || IN_PROGRESS_RE.test(text));
    const { due: newDue } = /\b(?:pushed|moved|slipp\w+|now due|rescheduled|extended)\b/i.test(text) ? extractDue(text) : { due: "" };
    if (!blocked && !done && !progress && !newDue) return;
    // A fresh commitment ("Marcus will ship a fix by Monday") is a new action, not a status change.
    if (!blocked && update.categories[i] === "action" && matchCommitment(unit)) return;

    const candidates = actions.filter((a) => (done ? a.status !== "done" : true));
    const match = bestMatch(candidates, (a) => a.task, text, (a) => {
      const owner = a.owner.split(/\s+/)[0];
      return owner && (unit.speaker === owner || new RegExp(`\\b${owner}\\b`).test(text)) ? 0.15 : 0;
    });
    if (!match || match.score < 0.5) return;
    const action = match.item;
    // "Scheduled" only completes an action whose task was to schedule something.
    const onlyScheduled = done && !DONE_RE.test(text.replace(/\b(?:scheduled|booked)\b/gi, "")) && /\b(?:scheduled|booked)\b/i.test(text);
    if (onlyScheduled && !/^(?:schedule|book|set up|arrange)\b/i.test(action.task)) {
      if (action.status === "open" || action.status === "blocked") action.status = "in_progress";
    } else if (blocked) {
      if (action.status !== "blocked") delta.blocked.push(action);
      action.status = "blocked";
    } else if (done) {
      action.status = "done";
      delta.closed.push(action);
    } else if (progress && (action.status === "open" || (unblocked && action.status === "blocked"))) {
      action.status = "in_progress";
    }
    if (newDue) action.due = newDue;
    if (update.categories[i] === "action") consumed.add(i);
  });

  // 2. New actions from the update.
  update.actions.forEach((action, k) => {
    if (consumed.has(update.actionUnits[k])) return;
    if (actions.some((a) => similarity(a.task, action.task) >= 0.6)) return;
    const added = { ...action, id: makeId("a", action.task, seen) };
    actions.push(added);
    delta.added.push(added);
  });

  // 3. Decisions carry forward; new ones are appended.
  const decisions = previous.decisions.map((d) => ({ ...d }));
  for (const d of update.decisions) {
    if (decisions.some((existing) => similarity(existing.text, d.text) >= 0.6)) continue;
    const added = { ...d, id: makeId("d", d.text, seen) };
    decisions.push(added);
    delta.newDecisions.push(added);
  }

  // 4. Risks: drop the ones the update resolves, add new ones.
  const statements = update.units.filter((u) => !u.text.trim().endsWith("?"));
  const risks: Risk[] = [];
  for (const risk of previous.risks) {
    const resolved = statements.some(
      (u) => RESOLVED_RE.test(u.text) && !BLOCKED_RE.test(u.text) && sharedTokens(u.text, risk.text) >= 2 && overlap(u.text, risk.text) >= 0.34,
    );
    if (resolved) delta.resolvedRisks.push(risk);
    else risks.push({ ...risk });
  }
  for (const r of update.risks) {
    if (risks.some((existing) => similarity(existing.text, r.text) >= 0.6)) continue;
    const added = { ...r, id: makeId("r", r.text, seen) };
    risks.push(added);
    delta.newRisks.push(added);
  }

  // 5. Questions: drop the ones the update answers, add new ones.
  const questions: Question[] = [];
  for (const q of previous.questions) {
    const answered = statements.some((u) => {
      const shared = sharedTokens(u.text, q.text);
      const score = overlap(u.text, q.text);
      const signal = /\b(?:confirmed|answer|decided|agreed|approved|yes|no need|not needed|will be|is needed|no review)\b/i.test(u.text);
      return (shared >= 3 && score >= 0.6) || (signal && shared >= 2 && score >= 0.4);
    });
    if (answered) delta.answered.push(q);
    else questions.push({ ...q });
  }
  for (const q of update.questions) {
    if (questions.some((existing) => similarity(existing.text, q.text) >= 0.6)) continue;
    questions.push({ ...q, id: makeId("q", q.text, seen) });
  }

  // 6. Summary: lead with what is new, keep the most important earlier context.
  const newPoints = pickPoints(update, Math.max(2, Math.ceil(limits.points / 2)));
  const keyPoints = [...newPoints];
  for (const point of previous.keyPoints) {
    if (keyPoints.length >= limits.points) break;
    if (!keyPoints.some((p) => similarity(p, point) >= 0.6)) keyPoints.push(point);
  }

  const counts: string[] = [];
  if (delta.closed.length) counts.push(`${delta.closed.length} action${delta.closed.length === 1 ? "" : "s"} closed`);
  if (delta.added.length) counts.push(`${delta.added.length} new`);
  if (delta.blocked.length) counts.push(`${delta.blocked.length} blocked`);
  if (delta.resolvedRisks.length) counts.push(`${delta.resolvedRisks.length} risk${delta.resolvedRisks.length === 1 ? "" : "s"} cleared`);
  const lead = update.rankedPoints[0] ?? delta.newDecisions[0]?.text ?? "";
  const tldrParts: string[] = [];
  if (lead) tldrParts.push(ensurePeriod(`Update: ${clip(lead, 200)}`));
  if (counts.length) tldrParts.push(ensurePeriod(`Since v${input.versionNumber - 1}: ${counts.join(", ")}`));
  if (delta.newDecisions[0] && lead !== delta.newDecisions[0].text) {
    tldrParts.push(ensurePeriod(`New decision: ${clip(delta.newDecisions[0].text, 180)}`));
  }
  const topRisk = delta.newRisks[0] ?? risks.find((r) => r.severity === "high");
  if (topRisk) tldrParts.push(ensurePeriod(`Main risk: ${clip(topRisk.text, 180)}`));
  const tldr = tldrParts.slice(0, limits.tldrSentences + 1).join(" ") || previous.tldr;

  const content: BriefContent = {
    title: previous.title || inferTitle(input.source),
    tldr: tldr.startsWith("Update:") && input.tone === "executive" ? tldr.replace(/^Update:/, "Bottom line:") : tldr,
    keyPoints,
    decisions: decisions.slice(-Math.max(limits.decisions, previous.decisions.length + 2)),
    questions,
    actions,
    risks,
    followUp: "",
  };
  content.followUp = buildFollowUp(content, input, delta);
  return content;
}

const cache = new WeakMap<GenerationInput, BriefContent>();

/** Builds a complete brief with deterministic extractive rules. */
export function buildDemoBrief(input: GenerationInput): BriefContent {
  const cached = cache.get(input);
  if (cached) return cached;
  const content = input.previous && input.update?.trim() ? updatedBrief(input, input.previous) : initialBrief(input);
  cache.set(input, content);
  return content;
}

/** Output of one pass in the same tagged-line format the Fireworks passes use. */
export function demoPassOutput(pass: PassId, input: GenerationInput): string {
  return serializePass(pass, buildDemoBrief(input));
}


