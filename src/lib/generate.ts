import { demoPassOutput } from "./demo/engine";
import type { PassEvent } from "./fireworks/events";
import { mergePasses, parsePass, type PassContent } from "./protocol";
import { inferTitle } from "./text";
import { PASS_IDS, type BriefContent, type Engine, type GenerationInput, type PassId, type PassMetric, type RunMetrics } from "./types";

export interface RunState {
  content: BriefContent;
  metrics: RunMetrics;
  /** Passes that have produced at least some content. */
  started: Record<PassId, boolean>;
  done: boolean;
}

export interface RunOptions {
  input: GenerationInput;
  /** Whether to call Fireworks through our server. False runs everything locally. */
  live: boolean;
  model: string;
  temperature: number;
  apiBase: string;
  signal: AbortSignal;
  /** Skip the progressive reveal of local output (reduced motion, tests). */
  instant?: boolean;
  /** Extra client-side safety timeout per pass (ms). */
  timeoutMs?: number;
  onUpdate: (state: RunState) => void;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

/** Reads newline-delimited JSON events from a streaming response. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<PassEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        try {
          yield JSON.parse(line) as PassEvent;
        } catch {
          // Ignore a malformed line rather than failing the whole pass.
        }
      }
    }
    const rest = buffer.trim();
    if (rest) {
      try {
        yield JSON.parse(rest) as PassEvent;
      } catch {}
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Runs the five extraction passes in parallel and reports progress after every chunk.
 * A live pass that fails or times out is redone by the local demo engine and labelled as such.
 */
export async function runGeneration(options: RunOptions): Promise<RunState> {
  const { input, signal, onUpdate } = options;
  const startedAt = Date.now();
  const t0 = now();
  const requested: Engine = options.live ? "fireworks" : "demo";
  const raw: Record<PassId, string> = { summary: "", decisions: "", actions: "", risks: "", followup: "" };
  const parts: Partial<Record<PassId, PassContent>> = {};
  const metrics: Record<PassId, PassMetric> = Object.fromEntries(
    PASS_IDS.map((pass) => [pass, { pass, engine: requested, status: "queued", chars: 0, model: options.live ? options.model : undefined } satisfies PassMetric]),
  ) as Record<PassId, PassMetric>;
  const fallbackTitle = input.previous?.title || inferTitle(input.source);

  const snapshot = (done = false): RunState => ({
    content: mergePasses(parts, fallbackTitle),
    metrics: {
      engine: requested,
      model: options.live ? options.model : undefined,
      startedAt,
      wallMs: Math.round(now() - t0),
      passes: PASS_IDS.map((p) => ({ ...metrics[p] })),
    },
    started: Object.fromEntries(PASS_IDS.map((p) => [p, raw[p].length > 0])) as Record<PassId, boolean>,
    done,
  });
  const publish = (pass: PassId) => {
    parts[pass] = parsePass(pass, raw[pass]);
    metrics[pass].chars = raw[pass].length;
    onUpdate(snapshot());
  };

  const runDemo = async (pass: PassId, index: number, fallbackReason?: string) => {
    const begin = now();
    const text = demoPassOutput(pass, input);
    const localComputeMs = Math.max(0, Math.round((now() - begin) * 10) / 10);
    metrics[pass] = { pass, engine: "demo", status: "streaming", chars: 0, localComputeMs, fallbackReason };
    raw[pass] = "";
    if (!options.instant) {
      // Local output is ready immediately; it is revealed in steps purely as a UI affordance.
      await sleep(60 + index * 110, signal);
      const lines = text.split("\n");
      const step = Math.max(1, Math.ceil(lines.length / 10));
      for (let i = 0; i < lines.length; i += step) {
        raw[pass] = lines.slice(0, i + step).join("\n");
        publish(pass);
        await sleep(55, signal);
      }
    }
    raw[pass] = text;
    metrics[pass].status = "done";
    publish(pass);
  };

  const runLive = async (pass: PassId, index: number) => {
    const begin = now();
    const control = new AbortController();
    const onAbort = () => control.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => control.abort(), (options.timeoutMs ?? 20_000) + 5_000);
    try {
      metrics[pass].status = "streaming";
      onUpdate(snapshot());
      const response = await fetch(`${options.apiBase}/api/pass`, {
        method: "POST",
        signal: control.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pass, model: options.model, temperature: options.temperature, input }),
      });
      if (!response.ok || !response.body) {
        const detail = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(detail?.error ?? `Server returned ${response.status}`);
      }
      let finished = false;
      for await (const event of readEvents(response.body)) {
        if (event.t === "meta") {
          metrics[pass].model = event.model;
        } else if (event.t === "delta") {
          if (metrics[pass].clientTtftMs === undefined) metrics[pass].clientTtftMs = Math.round(now() - begin);
          raw[pass] += event.text;
          publish(pass);
        } else if (event.t === "done") {
          finished = true;
          Object.assign(metrics[pass], {
            ttftMs: event.ttftMs,
            totalMs: event.totalMs,
            promptTokens: event.promptTokens,
            completionTokens: event.completionTokens,
            tokensPerSec: event.tokensPerSec,
            fwTtftMs: event.fwTtftMs,
            fwProcessingMs: event.fwProcessingMs,
          });
        } else if (event.t === "error") {
          throw new Error(event.message);
        }
      }
      if (!finished) throw new Error("The stream ended before Fireworks finished.");
      metrics[pass].clientTotalMs = Math.round(now() - begin);
      metrics[pass].status = "done";
      publish(pass);
    } catch (error) {
      if (signal.aborted) throw error;
      const reason = control.signal.aborted ? "Fireworks timed out" : error instanceof Error ? error.message : "Fireworks request failed";
      await runDemo(pass, index, reason);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  };

  onUpdate(snapshot());
  await Promise.all(PASS_IDS.map((pass, index) => (options.live ? runLive(pass, index) : runDemo(pass, index))));
  const final = snapshot(true);
  onUpdate(final);
  return final;
}
