/** Text utilities shared by the demo engine, the diff and the UI. Pure and deterministic. */

export const MAX_INPUT_CHARS = 200_000;
/** Above this size the source is condensed (head + tail kept) before it is sent to a model. */
export const MODEL_SOURCE_BUDGET = 48_000;
export const MIN_INPUT_CHARS = 40;

export function normalizeInput(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface TextStats {
  chars: number;
  words: number;
  lines: number;
  /** Rough estimate (chars / 4). Only used as an input-size hint, never as a metric. */
  estTokens: number;
  readMinutes: number;
}

export function countStats(text: string): TextStats {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return {
    chars: text.length,
    words,
    lines: trimmed ? trimmed.split("\n").length : 0,
    estTokens: Math.ceil(text.length / 4),
    readMinutes: Math.max(words ? 1 : 0, Math.round(words / 220)),
  };
}

/** Stable short id from a string (djb2). */
export function hashId(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function inferTitle(text: string): string {
  const lines = normalizeInput(text).split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return "Untitled brief";
  const heading = lines.slice(0, 6).find((l) => /^#{1,3}\s+\S/.test(l));
  let candidate = heading ? heading.replace(/^#{1,3}\s+/, "") : lines[0];
  candidate = candidate
    .replace(/^(subject|title|re|fwd?|topic|meeting)\s*:\s*/i, "")
    .replace(/[*_`#>]/g, "")
    .trim();
  if (candidate.length <= 72) return candidate.replace(/[.:;,\s]+$/, "") || "Untitled brief";
  const words = candidate.split(/\s+/).slice(0, 9).join(" ");
  return `${words.replace(/[.:;,\s]+$/, "")}…`;
}

/**
 * Keeps the head and the tail of a very large input so a model call stays inside its
 * context budget. Returns the original text when it already fits.
 */
export function condenseForModel(text: string, budget = MODEL_SOURCE_BUDGET): { text: string; condensed: boolean; omitted: number } {
  if (text.length <= budget) return { text, condensed: false, omitted: 0 };
  const head = Math.floor(budget * 0.65);
  const tail = budget - head;
  const omitted = text.length - budget;
  const headText = text.slice(0, head);
  const tailText = text.slice(text.length - tail);
  return {
    text: `${headText}\n\n[… ${omitted.toLocaleString("en-US")} characters omitted from the middle of a very long input …]\n\n${tailText}`,
    condensed: true,
    omitted,
  };
}

const STOPWORDS = new Set(
  "a an and are as at be been but by can could did do does for from had has have he her his i if in into is it its just me my no not of on or our she so that the their them then there these they this to up us was we were what when which who will with would you your about after all also any because before being both each few more most other over same some such than too very s t ll re ve d m need needs going get got make sure still now today".split(" "),
);

function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ied")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [])
    .map((w) => w.replace(/'s$|'$/g, ""))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
}

export function sharedTokens(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared;
}

/** Jaccard similarity over stemmed content words (0..1). */
export function similarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

/** Share of the smaller token set that also appears in the other one (0..1). */
export function overlap(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.min(ta.size, tb.size);
}

export function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function lowerFirst(text: string): string {
  if (!text) return text;
  // Keep acronyms and proper nouns ("SSO", "Priya", "I") intact.
  const first = text.split(/\s+/)[0];
  if (first.length > 1 && first === first.toUpperCase()) return text;
  if (first === "I" || /^I'/.test(first)) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function ensurePeriod(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

export function stripTrailingPunctuation(text: string): string {
  return text.trim().replace(/[.;,:\s]+$/, "");
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "")}…`;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "brief"
  );
}

export function formatMs(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

export function formatRelativeTime(timestamp: number, now: number): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  if (diff < 45_000) return "just now";
  if (diff < 60 * minute) return `${Math.max(1, Math.round(diff / minute))}m ago`;
  if (diff < 24 * 60 * minute) return `${Math.round(diff / (60 * minute))}h ago`;
  if (diff < 7 * 24 * 60 * minute) return `${Math.round(diff / (24 * 60 * minute))}d ago`;
  return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
