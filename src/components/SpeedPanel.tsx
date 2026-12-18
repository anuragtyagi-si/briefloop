"use client";

import { labelForModel } from "@/lib/fireworks/models";
import { PASS_LABELS } from "@/lib/protocol";
import { formatMs } from "@/lib/text";
import type { PassMetric, RunMetrics } from "@/lib/types";
import { Badge, cx, Icon } from "./ui";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-ink px-3 py-2" title={hint}>
      <dt className="truncate text-[11px] uppercase tracking-wider text-faint">{label}</dt>
      <dd className="mt-0.5 truncate font-mono text-[15px] font-medium text-fg">{value}</dd>
    </div>
  );
}

function passProgress(pass: PassMetric, running: boolean): number {
  if (pass.status === "done") return 100;
  if (pass.status === "queued") return 0;
  // Unknown final length while streaming: ease toward 90% as characters arrive.
  return running ? Math.min(90, 12 + Math.round(78 * (1 - Math.exp(-pass.chars / 500)))) : 100;
}

export function SpeedPanel({ metrics, running }: { metrics: RunMetrics | null; running: boolean }) {
  const passes = metrics?.passes ?? [];
  const live = passes.filter((p) => p.engine === "fireworks");
  const fallbacks = passes.filter((p) => p.fallbackReason);
  const finished = passes.filter((p) => p.status === "done").length;
  const isLive = live.length > 0;

  const ttfts = live.map((p) => p.ttftMs).filter((v): v is number => typeof v === "number");
  const completion = live.reduce((sum, p) => sum + (p.completionTokens ?? 0), 0);
  const rates = live.map((p) => p.tokensPerSec).filter((v): v is number => typeof v === "number");
  const slowest = Math.max(0, ...live.map((p) => p.totalMs ?? 0));
  const sequential = live.reduce((sum, p) => sum + (p.totalMs ?? 0), 0);
  const localMs = passes.reduce((sum, p) => sum + (p.localComputeMs ?? 0), 0);

  return (
    <section aria-labelledby="speed-panel-title" className="no-print rounded-2xl border border-line bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 id="speed-panel-title" className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="bolt" className="text-accent" />
          Speed
        </h2>
        {metrics &&
          (isLive ? (
            <Badge tone="accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Live · Fireworks
            </Badge>
          ) : (
            <Badge>Local demo · no model call</Badge>
          ))}
      </header>

      <div className="space-y-4 px-4 py-4">
        {metrics && isLive && (
          <p className="wrap-anywhere text-xs text-muted">
            Model <span className="font-mono text-fg">{labelForModel(live[0].model ?? metrics.model ?? "")}</span>
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-faint">
            <span>Parallel passes</span>
            <span className="font-mono" aria-live="polite">
              {finished}/{passes.length || 5} done
            </span>
          </div>
          <ul className="space-y-1.5">
            {passes.map((pass) => {
              const progress = passProgress(pass, running);
              return (
                <li key={pass.pass} className="rounded-lg border border-line bg-ink px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
                      <span
                        className={cx(
                          "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                          pass.status === "done" ? "bg-accent text-accent-ink" : "border border-line-strong text-faint",
                        )}
                      >
                        {pass.status === "done" ? <Icon name="check" width={10} height={10} strokeWidth={2.2} /> : pass.status === "streaming" ? <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent" /> : null}
                      </span>
                      <span className="truncate">{PASS_LABELS[pass.pass]}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-muted">
                      {pass.engine === "fireworks"
                        ? pass.status === "done"
                          ? pass.totalMs !== undefined
                            ? formatMs(pass.totalMs)
                            : "done"
                          : pass.clientTtftMs !== undefined
                            ? "streaming"
                            : "waiting"
                        : pass.status === "done"
                          ? "local"
                          : pass.status}
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1 overflow-hidden rounded-full bg-hover"
                    role="progressbar"
                    aria-label={`${PASS_LABELS[pass.pass]} pass`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    aria-valuetext={pass.status}
                  >
                    <div className={cx("h-full rounded-full transition-[width] duration-300 ease-out", pass.engine === "fireworks" ? "bg-accent" : "bg-faint")} style={{ width: `${progress}%` }} />
                  </div>
                  {pass.engine === "fireworks" && pass.status === "done" && (
                    <p className="mt-1.5 font-mono text-[11px] leading-4 text-faint">
                      {[pass.ttftMs !== undefined && `TTFT ${formatMs(pass.ttftMs)}`, pass.tokensPerSec !== undefined && `${Math.round(pass.tokensPerSec)} tok/s`, pass.completionTokens !== undefined && `${pass.completionTokens} tokens`].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {pass.fallbackReason && (
                    <p className="wrap-anywhere mt-1.5 flex items-start gap-1.5 text-[11px] leading-4 text-warn">
                      <Icon name="alert" width={12} height={12} className="mt-0.5" />
                      Fell back to local demo: {pass.fallbackReason}
                    </p>
                  )}
                </li>
              );
            })}
            {!passes.length && [0, 1, 2, 3, 4].map((i) => <li key={i} className="skeleton h-11 rounded-lg" />)}
          </ul>
        </div>

        {metrics && isLive && !running && (
          <>
            <dl className="grid grid-cols-2 gap-2">
              <Stat label="First token" value={ttfts.length ? formatMs(Math.min(...ttfts)) : "n/a"} hint="Fastest time to first token across the passes, measured by the app server around the Fireworks call." />
              <Stat label="Wall time" value={formatMs(metrics.wallMs)} hint="Time from clicking Generate until every pass finished, measured in your browser." />
              <Stat label="Tokens / sec" value={rates.length ? String(Math.round(rates.reduce((a, b) => a + b, 0) / rates.length)) : "n/a"} hint="Average per pass: completion tokens reported by Fireworks divided by generation time. Shown only when Fireworks reports usage." />
              <Stat label="Output tokens" value={completion ? completion.toLocaleString() : "n/a"} hint="Completion tokens reported by Fireworks, summed across passes." />
            </dl>
            {sequential > slowest && slowest > 0 && (
              <p className="text-xs leading-relaxed text-muted">
                The passes took <span className="font-mono text-fg">{formatMs(sequential)}</span> of model time in total and finished in <span className="font-mono text-fg">{formatMs(slowest)}</span> because
                they ran in parallel.
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-faint">Measured on this run. TTFT and totals are timed by the app server around each Fireworks call; token counts are the ones Fireworks reports.</p>
          </>
        )}

        {metrics && !isLive && !running && (
          <div className="rounded-lg border border-line bg-ink px-3 py-2.5 text-xs leading-relaxed text-muted">
            <p>
              Produced by the deterministic local engine in <span className="font-mono text-fg">{localMs < 1 ? "<1 ms" : formatMs(localMs)}</span> of in-browser compute. No model was called, so there is no
              time to first token or tokens per second to report.
            </p>
            <p className="mt-1.5 text-faint">Run the app on a server with FIREWORKS_API_KEY set to see live Fireworks metrics here.</p>
          </div>
        )}

        {fallbacks.length > 0 && !running && isLive && <p className="text-[11px] text-warn">{fallbacks.length} pass{fallbacks.length === 1 ? "" : "es"} used the local demo engine and are excluded from the numbers above.</p>}
      </div>
    </section>
  );
}
