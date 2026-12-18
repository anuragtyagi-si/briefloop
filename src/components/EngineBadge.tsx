"use client";

import { labelForModel } from "@/lib/fireworks/models";
import { resolveModel, useSettings, useStatus, type EngineStatus } from "@/lib/store";
import type { Settings } from "@/lib/types";
import { cx } from "./ui";

export function engineSummary(status: EngineStatus, settings: Settings): { live: boolean; label: string; detail: string } {
  if (status.state === "checking") return { live: false, label: "Checking engine", detail: "Asking the server whether a Fireworks key is configured." };
  if (status.state === "live") {
    if (settings.engine === "demo") return { live: false, label: "Local demo", detail: "Fireworks is available, but Settings forces the local demo engine." };
    return { live: true, label: "Live · Fireworks", detail: `Real Fireworks calls with ${labelForModel(resolveModel(settings, status), status.models)}.` };
  }
  const detail =
    status.reason === "static"
      ? "This is a static deployment with no server, so no Fireworks call is possible here. Output comes from the deterministic local engine."
      : status.reason === "no-key"
        ? "No FIREWORKS_API_KEY is set on the server. Output comes from the deterministic local engine."
        : "The server could not be reached. Output comes from the deterministic local engine.";
  return { live: false, label: "Local demo", detail };
}

export function EngineBadge({ className, onClick }: { className?: string; onClick?: () => void }) {
  const status = useStatus();
  const settings = useSettings();
  const { live, label, detail } = engineSummary(status, settings);
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      title={detail}
      aria-label={`Engine: ${label}. ${detail}`}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition",
        live ? "border-accent/40 bg-accent/10 text-accent" : "border-line-strong bg-raised text-muted",
        onClick && "hover:border-faint",
        className,
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", live ? "animate-pulse-dot bg-accent" : status.state === "checking" ? "animate-pulse-dot bg-faint" : "bg-faint")} />
      {label}
    </Tag>
  );
}
