import { similarity } from "./text";
import type { ActionItem, BriefContent, Decision, Question, Risk } from "./types";

export type ChangeKind = "added" | "removed" | "changed" | "unchanged";

export interface ItemDiff<T> {
  kind: ChangeKind;
  before?: T;
  after?: T;
  /** Names of the fields that differ when kind is "changed". */
  fields: string[];
}

/** How an action moved through the loop between two versions. */
export type ActionLoopState = "new" | "resolved" | "carried" | "closed" | "dropped";

export interface ActionDiff extends ItemDiff<ActionItem> {
  loop: ActionLoopState;
}

export interface BriefDiff {
  titleChanged: boolean;
  tldr: { changed: boolean; before: string; after: string };
  followUpChanged: boolean;
  keyPoints: ItemDiff<string>[];
  decisions: ItemDiff<Decision>[];
  questions: ItemDiff<Question>[];
  risks: ItemDiff<Risk>[];
  actions: ActionDiff[];
  actionSummary: Record<ActionLoopState, number>;
  totals: { added: number; removed: number; changed: number };
  hasChanges: boolean;
}

const MATCH_THRESHOLD = 0.6;

interface MatchOptions<T> {
  key: (item: T) => string;
  text: (item: T) => string;
  fields: Array<[name: string, get: (item: T) => string]>;
}

/**
 * Pairs items across two versions: first by stable key, then by wording similarity, so a
 * lightly reworded item reads as "changed" instead of one removal plus one addition.
 * Output keeps the order of the new version, with removed items appended.
 */
export function diffList<T>(before: T[], after: T[], options: MatchOptions<T>): ItemDiff<T>[] {
  const unmatched = new Map<number, T>(before.map((item, i) => [i, item]));
  const pairs = new Map<number, T>();

  after.forEach((item, ai) => {
    for (const [bi, candidate] of unmatched) {
      if (options.key(candidate) === options.key(item)) {
        pairs.set(ai, candidate);
        unmatched.delete(bi);
        return;
      }
    }
  });
  after.forEach((item, ai) => {
    if (pairs.has(ai)) return;
    let best: { bi: number; score: number } | null = null;
    for (const [bi, candidate] of unmatched) {
      const score = similarity(options.text(candidate), options.text(item));
      if (score >= MATCH_THRESHOLD && (!best || score > best.score)) best = { bi, score };
    }
    if (best) {
      pairs.set(ai, unmatched.get(best.bi) as T);
      unmatched.delete(best.bi);
    }
  });

  const result: ItemDiff<T>[] = after.map((item, ai) => {
    const previous = pairs.get(ai);
    if (previous === undefined) return { kind: "added", after: item, fields: [] };
    const fields = options.fields.filter(([, get]) => get(previous).trim() !== get(item).trim()).map(([name]) => name);
    return { kind: fields.length ? "changed" : "unchanged", before: previous, after: item, fields };
  });
  for (const item of unmatched.values()) result.push({ kind: "removed", before: item, fields: [] });
  return result;
}

function actionLoopState(diff: ItemDiff<ActionItem>): ActionLoopState {
  if (diff.kind === "added") return diff.after?.status === "done" ? "resolved" : "new";
  if (diff.kind === "removed") return "dropped";
  const wasDone = diff.before?.status === "done";
  const isDone = diff.after?.status === "done";
  if (isDone && !wasDone) return "resolved";
  if (isDone) return "closed";
  return "carried";
}

export function diffBriefs(before: BriefContent, after: BriefContent): BriefDiff {
  const keyPoints = diffList(before.keyPoints, after.keyPoints, {
    key: (p) => p.toLowerCase().trim(),
    text: (p) => p,
    fields: [["text", (p) => p]],
  });
  const decisions = diffList(before.decisions, after.decisions, {
    key: (d) => d.id,
    text: (d) => d.text,
    fields: [
      ["text", (d) => d.text],
      ["owner", (d) => d.owner],
      ["rationale", (d) => d.rationale],
    ],
  });
  const questions = diffList(before.questions, after.questions, {
    key: (q) => q.id,
    text: (q) => q.text,
    fields: [
      ["text", (q) => q.text],
      ["owner", (q) => q.owner],
    ],
  });
  const risks = diffList(before.risks, after.risks, {
    key: (r) => r.id,
    text: (r) => r.text,
    fields: [
      ["text", (r) => r.text],
      ["severity", (r) => r.severity],
      ["mitigation", (r) => r.mitigation],
      ["kind", (r) => r.kind],
    ],
  });
  const actions: ActionDiff[] = diffList(before.actions, after.actions, {
    key: (a) => a.id,
    text: (a) => a.task,
    fields: [
      ["task", (a) => a.task],
      ["owner", (a) => a.owner],
      ["due", (a) => a.due],
      ["priority", (a) => a.priority],
      ["status", (a) => a.status],
    ],
  }).map((d) => ({ ...d, loop: actionLoopState(d) }));

  const actionSummary: Record<ActionLoopState, number> = { new: 0, resolved: 0, carried: 0, closed: 0, dropped: 0 };
  for (const a of actions) actionSummary[a.loop]++;

  const totals = { added: 0, removed: 0, changed: 0 };
  for (const list of [keyPoints, decisions, questions, risks, actions] as ItemDiff<unknown>[][]) {
    for (const d of list) {
      if (d.kind === "added") totals.added++;
      else if (d.kind === "removed") totals.removed++;
      else if (d.kind === "changed") totals.changed++;
    }
  }
  const tldrChanged = before.tldr.trim() !== after.tldr.trim();
  const titleChanged = before.title.trim() !== after.title.trim();
  const followUpChanged = before.followUp.trim() !== after.followUp.trim();
  if (tldrChanged) totals.changed++;

  return {
    titleChanged,
    tldr: { changed: tldrChanged, before: before.tldr, after: after.tldr },
    followUpChanged,
    keyPoints,
    decisions,
    questions,
    risks,
    actions,
    actionSummary,
    totals,
    hasChanges: totals.added + totals.removed + totals.changed > 0 || titleChanged || followUpChanged,
  };
}

/** One-line summary such as "2 new, 3 resolved, 4 carried forward". */
export function summarizeActionLoop(summary: Record<ActionLoopState, number>): string {
  const parts: string[] = [];
  if (summary.new) parts.push(`${summary.new} new`);
  if (summary.resolved) parts.push(`${summary.resolved} resolved`);
  if (summary.carried) parts.push(`${summary.carried} carried forward`);
  if (summary.dropped) parts.push(`${summary.dropped} dropped`);
  return parts.join(", ") || "No action changes";
}
