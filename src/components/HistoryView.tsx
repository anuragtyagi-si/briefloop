"use client";

import { useEffect, useRef, useState } from "react";
import { navigate, onCommand, useBriefs, useHydrated } from "@/lib/store";
import { filterBriefs, type HistoryFilter } from "@/lib/storage";
import { formatDateTime, formatRelativeTime } from "@/lib/text";
import type { Brief } from "@/lib/types";
import { Badge, Button, cx, EmptyState, Icon, IconButton, Skeleton } from "./ui";

const FILTERS: Array<{ value: HistoryFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "open", label: "Open actions" },
  { value: "looped", label: "Updated" },
  { value: "fireworks", label: "Fireworks" },
  { value: "demo", label: "Local demo" },
];

export function HistoryView({ onRename, onDelete }: { onRename: (brief: Brief) => void; onDelete: (brief: Brief) => void }) {
  const hydrated = useHydrated();
  const briefs = useBriefs();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [now] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => onCommand((command) => command === "focus-search" && searchRef.current?.focus()), []);

  const visible = filterBriefs(briefs, query, filter);

  return (
    <div className="mx-auto w-full max-w-5xl animate-fade px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your briefs</h1>
          <p className="mt-1 text-sm text-muted">Stored in this browser only. Nothing is uploaded.</p>
        </div>
        <Button variant="primary" icon="plus" onClick={() => navigate({ name: "new" })}>
          New brief
        </Button>
      </div>

      {!hydrated ? (
        <div className="mt-8 space-y-3" role="status" aria-label="Loading briefs">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : briefs.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon="history"
            title="No briefs yet"
            body="Generate your first brief from your own notes or from a built-in sample. It will show up here."
            action={
              <Button variant="primary" icon="sparkle" onClick={() => navigate({ name: "new" })}>
                Create a brief
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative sm:w-72">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <label htmlFor="history-search" className="sr-only">
                Search briefs
              </label>
              <input
                id="history-search"
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search titles, actions, owners"
                className="h-9 w-full rounded-lg border border-line-strong bg-panel pl-9 pr-3 text-sm outline-none transition placeholder:text-faint focus:border-faint"
              />
            </div>
            <div role="radiogroup" aria-label="Filter briefs" className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={cx(
                    "h-8 rounded-full border px-3 text-[13px] font-medium transition",
                    filter === f.value ? "border-accent/50 bg-accent/10 text-accent" : "border-line-strong bg-raised text-muted hover:border-faint hover:text-fg",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 text-xs text-faint" aria-live="polite">
            {visible.length} of {briefs.length} brief{briefs.length === 1 ? "" : "s"}
          </p>

          {visible.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon="search"
                title="No briefs match"
                body="Try a different search term or clear the filter."
                action={
                  <Button
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                    }}
                  >
                    Clear search and filter
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {visible.map((brief) => {
                const latest = brief.versions[brief.versions.length - 1];
                const open = latest.content.actions.filter((a) => a.status !== "done").length;
                const live = latest.metrics.passes.some((p) => p.engine === "fireworks");
                return (
                  <li key={brief.id} className="group relative rounded-xl border border-line bg-panel transition hover:border-line-strong">
                    <div className="flex items-start gap-2 p-4">
                      <div className="min-w-0 flex-1">
                        <h2 className="wrap-anywhere font-semibold leading-snug">
                          <a href={`#/b/${brief.id}`} className="rounded outline-offset-4 after:absolute after:inset-0 after:rounded-xl">
                            {brief.title}
                          </a>
                        </h2>
                        <p className="wrap-anywhere mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{latest.content.tldr || "No summary."}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-faint">
                          <Badge tone="accent">v{latest.number}</Badge>
                          <Badge>{open} open action{open === 1 ? "" : "s"}</Badge>
                          <Badge>{latest.content.decisions.length} decision{latest.content.decisions.length === 1 ? "" : "s"}</Badge>
                          <Badge tone="outline">{live ? "Fireworks" : "Local demo"}</Badge>
                          <time className="ml-1" dateTime={new Date(brief.updatedAt).toISOString()} title={formatDateTime(brief.updatedAt)}>
                            Updated {formatRelativeTime(brief.updatedAt, now)}
                          </time>
                        </div>
                      </div>
                      <div className="relative z-10 flex shrink-0 flex-col gap-0.5 sm:flex-row">
                        <IconButton icon="edit" label={`Rename ${brief.title}`} onClick={() => onRename(brief)} />
                        <IconButton icon="trash" label={`Delete ${brief.title}`} className="hover:text-danger" onClick={() => onDelete(brief)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
