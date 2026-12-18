import { readPerfMetrics, tokensPerSecond, type PassEvent } from "@/lib/fireworks/events";
import { buildPassPrompt } from "@/lib/fireworks/prompts";
import { fireworksConfig } from "@/lib/server-config";
import { MAX_INPUT_CHARS, MIN_INPUT_CHARS } from "@/lib/text";
import { PASS_IDS, type BriefContent, type GenerationInput, type PassId } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function bad(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

function parseBody(body: unknown): { pass: PassId; model: string; temperature: number; input: GenerationInput } | string {
  if (!body || typeof body !== "object") return "Invalid request body.";
  const b = body as Record<string, unknown>;
  if (typeof b.pass !== "string" || !PASS_IDS.includes(b.pass as PassId)) return "Unknown pass.";
  const input = b.input as Record<string, unknown> | undefined;
  if (!input || typeof input.source !== "string") return "Missing source text.";
  if (input.source.trim().length < MIN_INPUT_CHARS) return "Source text is too short.";
  if (input.source.length > MAX_INPUT_CHARS) return "Source text is too large.";
  if (input.update !== undefined && typeof input.update !== "string") return "Invalid update.";
  if (typeof input.update === "string" && input.update.length > MAX_INPUT_CHARS) return "Update is too large.";
  const length = input.length === "short" || input.length === "detailed" ? input.length : "standard";
  const tone = input.tone === "executive" || input.tone === "friendly" ? input.tone : "crisp";
  const temperature = typeof b.temperature === "number" && Number.isFinite(b.temperature) ? Math.min(1.5, Math.max(0, b.temperature)) : 0.2;
  const model = typeof b.model === "string" ? b.model.trim() : "";
  if (model && !/^[\w./:-]{3,200}$/.test(model)) return "Invalid model id.";
  return {
    pass: b.pass as PassId,
    model,
    temperature,
    input: {
      source: input.source,
      update: typeof input.update === "string" && input.update.trim() ? input.update : undefined,
      previous: input.previous && typeof input.previous === "object" ? (input.previous as BriefContent) : undefined,
      versionNumber: typeof input.versionNumber === "number" ? input.versionNumber : 1,
      length,
      tone,
    },
  };
}

export async function POST(request: Request) {
  const config = fireworksConfig();
  if (!config.apiKey) return bad(409, "No Fireworks API key is configured on the server.");

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return bad(400, "Invalid JSON.");
  }
  const parsed = parseBody(json);
  if (typeof parsed === "string") return bad(400, parsed);

  const model = parsed.model || config.defaultModel;
  const prompt = buildPassPrompt(parsed.pass, parsed.input);
  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: PassEvent) => {
        if (!closed) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      const finish = () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      };
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        abort.abort();
      }, config.timeoutMs);
      const started = performance.now();
      try {
        send({ t: "meta", model });
        const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
          method: "POST",
          signal: abort.signal,
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify({
            model,
            stream: true,
            temperature: parsed.temperature,
            max_tokens: prompt.maxTokens,
            perf_metrics_in_response: true,
            messages: [
              { role: "system", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
          }),
        });
        if (!upstream.ok || !upstream.body) {
          const detail = (await upstream.text().catch(() => "")).slice(0, 300);
          let message = `Fireworks returned ${upstream.status}`;
          try {
            const err = JSON.parse(detail) as { error?: { message?: string } | string };
            const m = typeof err.error === "string" ? err.error : err.error?.message;
            if (m) message += `: ${m}`;
          } catch {}
          send({ t: "error", message });
          return;
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let ttftMs: number | undefined;
        let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
        let perf: unknown;
        let chars = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline: number;
          while ((newline = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            let chunk: {
              choices?: Array<{ delta?: { content?: string | null } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
              perf_metrics?: unknown;
              error?: { message?: string };
            };
            try {
              chunk = JSON.parse(data);
            } catch {
              continue;
            }
            if (chunk.error?.message) {
              send({ t: "error", message: `Fireworks error: ${chunk.error.message}` });
              return;
            }
            if (chunk.usage) usage = chunk.usage;
            if (chunk.perf_metrics) perf = chunk.perf_metrics;
            const text = chunk.choices?.[0]?.delta?.content;
            if (text) {
              if (ttftMs === undefined) ttftMs = Math.round(performance.now() - started);
              chars += text.length;
              send({ t: "delta", text });
            }
          }
        }
        if (!chars) {
          send({ t: "error", message: "Fireworks returned an empty response." });
          return;
        }
        const totalMs = Math.round(performance.now() - started);
        send({
          t: "done",
          ttftMs,
          totalMs,
          promptTokens: usage?.prompt_tokens,
          completionTokens: usage?.completion_tokens,
          tokensPerSec: tokensPerSecond(usage?.completion_tokens, totalMs, ttftMs),
          ...readPerfMetrics(perf),
        });
      } catch (error) {
        if (timedOut) send({ t: "error", message: `Fireworks did not finish within ${Math.round(config.timeoutMs / 1000)}s.` });
        else if (!request.signal.aborted) send({ t: "error", message: error instanceof Error ? `Could not reach Fireworks: ${error.message}` : "Could not reach Fireworks." });
      } finally {
        clearTimeout(timer);
        finish();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
