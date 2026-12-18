import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDemoBrief } from "./demo/engine";
import { readPerfMetrics, tokensPerSecond } from "./fireworks/events";
import { buildPassPrompt } from "./fireworks/prompts";
import { runGeneration } from "./generate";
import { SAMPLES } from "./samples";
import type { GenerationInput } from "./types";

const input: GenerationInput = { source: SAMPLES[0].source, versionNumber: 1, length: "standard", tone: "crisp" };
const ndjson = (events: object[]) =>
  new Response(new ReadableStream({ start(c) { for (const e of events) c.enqueue(new TextEncoder().encode(JSON.stringify(e) + "\n")); c.close(); } }));

const noIds = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" ? undefined : x)));
afterEach(() => vi.unstubAllGlobals());

describe("runGeneration", () => {
  it("runs entirely locally in demo mode and never claims Fireworks metrics", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const updates: number[] = [];
    const result = await runGeneration({ input, live: false, model: "", temperature: 0.2, apiBase: "", instant: true, signal: new AbortController().signal, onUpdate: (s) => updates.push(s.metrics.passes.filter((p) => p.status === "done").length) });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(noIds(result.content)).toEqual(noIds(buildDemoBrief(input)));
    expect(result.metrics.engine).toBe("demo");
    expect(result.metrics.passes).toHaveLength(5);
    for (const p of result.metrics.passes) {
      expect(p).toMatchObject({ engine: "demo", status: "done" });
      expect(p.ttftMs ?? p.tokensPerSec ?? p.model ?? p.completionTokens).toBeUndefined();
    }
    expect(updates.at(-1)).toBe(5);
  });

  it("streams live passes and falls back per pass with a reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const { pass } = JSON.parse(init.body as string) as { pass: string };
        if (pass === "risks") return ndjson([{ t: "meta", model: "m" }, { t: "error", message: "Fireworks returned 429" }]);
        if (pass === "followup") return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
        if (pass === "actions")
          return ndjson([{ t: "meta", model: "m" }, { t: "delta", text: "ACTION: Ship it | Ana | Fri" }, { t: "delta", text: "day | high | open\n" }, { t: "done", ttftMs: 120, totalMs: 400, completionTokens: 56, promptTokens: 900, tokensPerSec: 200 }]);
        return ndjson([{ t: "meta", model: "m" }, { t: "delta", text: pass === "summary" ? "TITLE: Live title\nTLDR: Live summary." : "DECISION: Go | Priya | -" }, { t: "done", totalMs: 300 }]);
      }),
    );
    const result = await runGeneration({ input, live: true, model: "m", temperature: 0.2, apiBase: "", instant: true, signal: new AbortController().signal, onUpdate: () => {} });
    const by = Object.fromEntries(result.metrics.passes.map((p) => [p.pass, p]));
    expect(result.content.title).toBe("Live title");
    expect(result.content.actions[0]).toMatchObject({ task: "Ship it", owner: "Ana", due: "Friday", priority: "high" });
    expect(by.actions).toMatchObject({ engine: "fireworks", ttftMs: 120, totalMs: 400, tokensPerSec: 200, completionTokens: 56 });
    expect(by.summary.tokensPerSec).toBeUndefined();
    expect(by.risks).toMatchObject({ engine: "demo", fallbackReason: "Fireworks returned 429" });
    expect(by.risks.ttftMs).toBeUndefined();
    expect(by.followup).toMatchObject({ engine: "demo", fallbackReason: "boom" });
    expect(noIds(result.content.risks)).toEqual(noIds(buildDemoBrief(input).risks));
  });

  it("stops when aborted", async () => {
    const control = new AbortController();
    const run = runGeneration({ input, live: false, model: "", temperature: 0, apiBase: "", signal: control.signal, onUpdate: () => {} });
    control.abort();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("fireworks helpers", () => {
  it("never estimates tokens per second without reported usage", () => {
    expect(tokensPerSecond(undefined, 500, 100)).toBeUndefined();
    expect(tokensPerSecond(0, 500, 100)).toBeUndefined();
    expect(tokensPerSecond(100, 100, 100)).toBeUndefined();
    expect(tokensPerSecond(200, 1100, 100)).toBe(200);
  });

  it("reads perf metrics defensively", () => {
    expect(readPerfMetrics({ "fireworks-server-time-to-first-token": "0.123", "fireworks-server-processing-time": 0.5, other: "x" })).toEqual({ fwTtftMs: 123, fwProcessingMs: 500 });
    expect(readPerfMetrics(null)).toEqual({});
  });

  it("builds prompts that reflect settings and the loop", () => {
    const first = buildPassPrompt("actions", { ...input, length: "short", tone: "executive" });
    expect(first.system).toContain("ACTION:");
    expect(first.system).toContain("at most 3 items");
    expect(first.system).toContain("executive");
    expect(first.user).not.toContain("<update>");
    const previous = buildDemoBrief(input);
    const looped = buildPassPrompt("actions", { ...input, update: SAMPLES[0].followUps[0], previous, versionNumber: 2 });
    expect(looped.user).toContain("<previous_brief");
    expect(looped.user).toContain("<update>");
    expect(looped.system).toContain("Keep the exact task wording");
    expect(buildPassPrompt("summary", { ...input, source: "x".repeat(100_000) }).condensed).toBe(true);
  });
});
