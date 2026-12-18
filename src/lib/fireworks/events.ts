/** NDJSON events streamed from /api/pass to the browser. */
export type PassEvent =
  | { t: "meta"; model: string }
  | { t: "delta"; text: string }
  | {
      t: "done";
      ttftMs?: number;
      totalMs: number;
      promptTokens?: number;
      completionTokens?: number;
      tokensPerSec?: number;
      fwTtftMs?: number;
      fwProcessingMs?: number;
    }
  | { t: "error"; message: string };

export interface PassRequest {
  pass: string;
  model: string;
  temperature: number;
  input: unknown;
}

/** Pulls numbers out of Fireworks' perf_metrics object without assuming exact key names. */
export function readPerfMetrics(perf: unknown): { fwTtftMs?: number; fwProcessingMs?: number } {
  if (!perf || typeof perf !== "object") return {};
  const out: { fwTtftMs?: number; fwProcessingMs?: number } = {};
  for (const [key, value] of Object.entries(perf as Record<string, unknown>)) {
    const num = typeof value === "number" ? value : typeof value === "string" ? Number.parseFloat(value) : NaN;
    if (!Number.isFinite(num)) continue;
    const k = key.toLowerCase();
    // Fireworks reports these in seconds.
    if (k.includes("time-to-first-token")) out.fwTtftMs = Math.round(num * 1000);
    else if (k.includes("server-processing-time") || k.endsWith("processing-time")) out.fwProcessingMs = Math.round(num * 1000);
  }
  return out;
}

/** Tokens per second from reported usage and measured generation time. Undefined when either is missing. */
export function tokensPerSecond(completionTokens: number | undefined, totalMs: number, ttftMs: number | undefined): number | undefined {
  if (!completionTokens || completionTokens < 1) return undefined;
  const genMs = totalMs - (ttftMs ?? 0);
  if (genMs <= 0) return undefined;
  return Math.round((completionTokens / genMs) * 10000) / 10;
}
