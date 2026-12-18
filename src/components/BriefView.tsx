"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { diffBriefs, type ActionDiff, type ActionLoopState, type BriefDiff, type ChangeKind, type ItemDiff } from "@/lib/diff";
import { briefToMarkdown, describeEngine, exportFilename, STATUS_LABELS } from "@/lib/markdown";
import { getSample } from "@/lib/samples";
import { cancelRun, navigate, onCommand, retryRun, startGeneration, toast, updateVersion, useBriefs, useHydrated, useRun } from "@/lib/store";
import { formatDateTime, formatRelativeTime } from "@/lib/text";
import { EMPTY_CONTENT, type ActionItem, type ActionStatus, type Brief, type BriefContent, type PassId } from "@/lib/types";
import { ShareCardDialog } from "./ShareCard";
import { SpeedPanel } from "./SpeedPanel";
import { Badge, Button, copyText, cx, downloadFile, EmptyState, Icon, IconButton, Skeleton, type IconName } from "./ui";

const MIN_UPDATE_CHARS = 20;

function asUnchanged<T>(items: T[]): ItemDiff<T>[] {
  return items.map((item) => ({ kind: "unchanged" as const, after: item, fields: [] }));
}

function ChangeTag({ kind }: { kind: ChangeKind }) {
  if (kind === "unchanged") return null;
  return <Badge tone={kind === "added" ? "accent" : kind === "removed" ? "danger" : "warn"}>{kind === "added" ? "New" : kind === "removed" ? "Removed" : "Changed"}</Badge>;
}

function rowTone(kind: ChangeKind): string {
  return cx(kind === "added" && "border-l-accent bg-accent/[0.04]", kind === "removed" && "border-l-danger/60 opacity-70", kind === "changed" && "border-l-warn/70", kind === "unchanged" && "border-l-transparent");
}

function Section({ title, icon, count, children, loading, empty, action }: { title: string; icon: IconName; count?: number; children: ReactNode; loading: boolean; empty?: string; action?: ReactNode }) {
  return (
    <section className="print-plain rounded-2xl border border-line bg-panel" aria-busy={loading}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon name={icon} className="text-faint" />
          {title}
          {typeof count === "number" && count > 0 && <span className="font-mono text-xs font-normal text-faint">{count}</span>}
        </h2>
        {action}
      </header>
      <div className="px-4 py-3 sm:px-5 sm:py-4">
        {loading ? (
          <div className="space-y-2.5 py-1" role="status" aria-label={`Extracting ${title.toLowerCase()}`}>
            <Skeleton className="w-11/12" />
            <Skeleton className="w-9/12" />
            <Skeleton className="w-10/12" />
          </div>
        ) : empty ? (
          <p className="py-1 text-sm text-faint">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

const LOOP_BADGE: Record<ActionLoopState, { label: string; tone: "accent" | "neutral" | "danger" | "outline" } | null> = {
  new: { label: "New", tone: "accent" },
  resolved: { label: "Resolved", tone: "accent" },
  carried: { label: "Carried forward", tone: "outline" },
  closed: null,
  dropped: { label: "Dropped", tone: "danger" },
};

function StatusControl({ action, editable, onChange }: { action: ActionItem; editable: boolean; onChange: (status: ActionStatus) => void }) {
  const tone = cx(
    action.status === "done" && "border-accent/40 bg-accent/10 text-accent",
    action.status === "blocked" && "border-danger/40 bg-danger/10 text-danger",
    action.status === "in_progress" && "border-warn/40 bg-warn/10 text-warn",
    action.status === "open" && "border-line-strong bg-raised text-muted",
  );
  if (!editable) return <span className={cx("print-chip inline-flex h-6 items-center rounded-md border px-2 text-[11px] font-medium", tone)}>{STATUS_LABELS[action.status]}</span>;
  return (
    <select
      aria-label={`Status of "${action.task}"`}
      value={action.status}
      onChange={(event) => onChange(event.target.value as ActionStatus)}
      className={cx("print-chip h-6 max-w-full appearance-none rounded-md border px-2 text-[11px] font-medium outline-none transition hover:border-faint", tone)}
    >
      {(Object.keys(STATUS_LABELS) as ActionStatus[]).map((s) => (
        <option key={s} value={s} className="bg-panel text-fg">
          {STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

function BriefBody({ content, diff, started, running, editable, onStatus }: { content: BriefContent; diff: BriefDiff | null; started: Record<PassId, boolean> | null; running: boolean; editable: boolean; onStatus: (id: string, status: ActionStatus) => void }) {
  const waiting = (pass: PassId) => running && !(started?.[pass] ?? false);
  const keyPoints = diff ? diff.keyPoints : asUnchanged(content.keyPoints);
  const decisions = diff ? diff.decisions : asUnchanged(content.decisions);
  const questions = diff ? diff.questions : asUnchanged(content.questions);
  const risks = diff ? diff.risks : asUnchanged(content.risks);
  const actions: ActionDiff[] = diff ? diff.actions : content.actions.map((a) => ({ kind: "unchanged", after: a, fields: [], loop: "carried" }));
  const openCount = content.actions.filter((a) => a.status !== "done").length;

  return (
    <div className="space-y-4">
      <Section title="TL;DR" icon="sparkle" loading={waiting("summary") || (running && !content.tldr)}>
        <p className="wrap-anywhere text-[15px] leading-relaxed sm:text-base">{content.tldr || "No summary could be extracted."}</p>
        {diff?.tldr.changed && diff.tldr.before && (
          <details className="no-print mt-3 text-sm">
            <summary className="text-xs text-faint hover:text-fg">Previous TL;DR</summary>
            <p className="wrap-anywhere mt-1.5 text-muted line-through decoration-danger/50">{diff.tldr.before}</p>
          </details>
        )}
      </Section>

      <Section title="Key points" icon="list" count={content.keyPoints.length} loading={waiting("summary")} empty={keyPoints.length ? undefined : "No key points found."}>
        <ul className="-mx-2 space-y-0.5">
          {keyPoints.map((d, i) => (
            <li key={i} className={cx("flex animate-fade items-start gap-2.5 rounded-md border-l-2 px-2 py-1.5 text-sm", rowTone(d.kind))}>
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-faint" />
              <span className={cx("wrap-anywhere min-w-0 flex-1 leading-relaxed", d.kind === "removed" && "line-through")}>{d.after ?? d.before}</span>
              <ChangeTag kind={d.kind} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Decisions" icon="gavel" count={content.decisions.length} loading={waiting("decisions")} empty={decisions.length ? undefined : "No decisions were recorded in the input."}>
        <ul className="-mx-2 space-y-0.5">
          {decisions.map((d, i) => {
            const item = d.after ?? d.before!;
            return (
              <li key={item.id + i} className={cx("animate-fade rounded-md border-l-2 px-2 py-2 text-sm", rowTone(d.kind))}>
                <div className="flex items-start gap-2.5">
                  <Icon name="check" className={cx("mt-0.5", d.kind === "removed" ? "text-faint" : "text-accent")} />
                  <span className={cx("wrap-anywhere min-w-0 flex-1 leading-relaxed", d.kind === "removed" && "line-through")}>{item.text}</span>
                  <ChangeTag kind={d.kind} />
                </div>
                {(item.owner || item.rationale) && (
                  <p className="wrap-anywhere mt-1 pl-[26px] text-xs text-muted">
                    {item.owner && <span>Decided by {item.owner}</span>}
                    {item.owner && item.rationale && " · "}
                    {item.rationale && <span>Why: {item.rationale}</span>}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        title="Action items"
        icon="flag"
        count={content.actions.length}
        loading={waiting("actions")}
        empty={actions.length ? undefined : "No action items found. Commitments like \"Sam will send the report by Friday\" are picked up automatically."}
        action={content.actions.length > 0 && !running ? <span className="text-xs text-faint">{openCount} open</span> : undefined}
      >
        <ul className="-mx-2 space-y-1">
          {actions.map((d, i) => {
            const a = d.after ?? d.before!;
            const badge = diff ? LOOP_BADGE[d.loop] : null;
            const previousStatus = d.kind === "changed" && d.fields.includes("status") && d.before ? d.before.status : null;
            return (
              <li key={a.id + i} className={cx("animate-fade rounded-md border-l-2 px-2 py-2", rowTone(d.loop === "resolved" ? "added" : d.kind), a.status === "done" && d.kind !== "removed" && !diff && "opacity-75")}>
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 sm:flex-nowrap">
                  <p className={cx("wrap-anywhere min-w-0 flex-1 basis-full text-sm leading-relaxed sm:basis-auto", (a.status === "done" || d.kind === "removed") && "text-muted line-through decoration-faint")}>{a.task}</p>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
                    {a.priority === "high" && <Badge tone="danger">High</Badge>}
                    {a.priority === "low" && <Badge>Low</Badge>}
                    {d.kind === "removed" ? <Badge>{STATUS_LABELS[a.status]}</Badge> : <StatusControl action={a} editable={editable} onChange={(status) => onStatus(a.id, status)} />}
                  </div>
                </div>
                <p className="wrap-anywhere mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                  <span>
                    <span className="text-faint">Owner</span> {a.owner || "Unassigned"}
                  </span>
                  <span>
                    <span className="text-faint">Due</span> {a.due || "No date"}
                  </span>
                  {previousStatus && (
                    <span className="text-faint">
                      was {STATUS_LABELS[previousStatus].toLowerCase()}
                    </span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Risks and blockers" icon="alert" count={content.risks.length} loading={waiting("risks")} empty={risks.length ? undefined : "No risks or blockers were raised."}>
        <ul className="-mx-2 space-y-0.5">
          {risks.map((d, i) => {
            const r = d.after ?? d.before!;
            return (
              <li key={r.id + i} className={cx("animate-fade rounded-md border-l-2 px-2 py-2 text-sm", rowTone(d.kind))}>
                <div className="flex items-start gap-2.5">
                  <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", r.severity === "high" ? "bg-danger" : r.severity === "medium" ? "bg-warn" : "bg-faint")} title={`${r.severity} severity`} />
                  <span className={cx("wrap-anywhere min-w-0 flex-1 leading-relaxed", d.kind === "removed" && "line-through")}>{r.text}</span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    {d.kind === "removed" ? <Badge tone="accent">Cleared</Badge> : <ChangeTag kind={d.kind} />}
                    {r.kind === "blocker" && <Badge tone="danger">Blocker</Badge>}
                    <Badge tone="outline">{r.severity}</Badge>
                  </span>
                </div>
                {r.mitigation && <p className="wrap-anywhere mt-1 pl-[18px] text-xs text-muted">Mitigation: {r.mitigation}</p>}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Open questions" icon="question" count={content.questions.length} loading={waiting("decisions")} empty={questions.length ? undefined : "No open questions."}>
        <ul className="-mx-2 space-y-0.5">
          {questions.map((d, i) => {
            const q = d.after ?? d.before!;
            return (
              <li key={q.id + i} className={cx("flex animate-fade items-start gap-2.5 rounded-md border-l-2 px-2 py-1.5 text-sm", rowTone(d.kind))}>
                <span className="mt-0.5 font-mono text-xs text-faint">?</span>
                <span className={cx("wrap-anywhere min-w-0 flex-1 leading-relaxed", d.kind === "removed" && "line-through")}>
                  {q.text}
                  {q.owner && <span className="ml-2 text-xs text-muted">raised by {q.owner}</span>}
                </span>
                {d.kind === "removed" ? <Badge tone="accent">Answered</Badge> : <ChangeTag kind={d.kind} />}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        title="Follow-up message draft"
        icon="mail"
        loading={waiting("followup")}
        empty={content.followUp ? undefined : "No follow-up draft."}
        action={
          content.followUp && !running ? (
            <Button size="sm" variant="ghost" icon="copy" className="no-print -my-1" onClick={async () => toast((await copyText(content.followUp)) ? "Follow-up message copied" : "Copy failed", "success")}>
              Copy
            </Button>
          ) : undefined
        }
      >
        <pre className="wrap-anywhere whitespace-pre-wrap font-sans text-sm leading-relaxed text-muted">{content.followUp}</pre>
      </Section>
    </div>
  );
}

function LoopComposer({ brief, disabled }: { brief: Brief; disabled: boolean }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const next = brief.versions[brief.versions.length - 1].number + 1;
  const sampleUpdate = getSample(brief.sampleId)?.followUps[brief.versions.length - 1];
  const tooShort = text.trim().length < MIN_UPDATE_CHARS;

  const submit = () => {
    if (disabled) return;
    if (tooShort) {
      toast(text.trim() ? "Add a bit more detail to the update." : "Write or paste what happened since this brief.", "error");
      ref.current?.focus();
      return;
    }
    void startGeneration({ briefId: brief.id, update: text });
    setText("");
  };
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });
  useEffect(
    () =>
      onCommand((command) => {
        if (command === "focus-update") {
          ref.current?.focus();
          ref.current?.scrollIntoView({ block: "center" });
        }
        if (command === "generate" && document.activeElement === ref.current) submitRef.current();
      }),
    [],
  );

  return (
    <section className="no-print rounded-2xl border border-accent/25 bg-[linear-gradient(180deg,rgba(200,245,96,0.05),transparent_70%)] bg-panel" aria-labelledby="loop-title">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 id="loop-title" className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="loop" className="text-accent" />
          Keep the loop going
        </h2>
        {sampleUpdate && (
          <Button size="sm" variant="ghost" icon="sparkle" onClick={() => { setText(sampleUpdate); ref.current?.focus(); }}>
            Use sample update
          </Button>
        )}
      </header>
      <div className="px-4 pb-4 pt-2 sm:px-5">
        <label htmlFor="loop-update" className="text-[13px] text-muted">
          What happened since v{next - 1}? Paste a reply, a standup note or a status thread. Actions are matched and carried forward.
        </label>
        <textarea
          id="loop-update"
          ref={ref}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          maxLength={200_000}
          spellCheck={false}
          placeholder={"Marcus: the fallback is merged.\nSofia: training is blocked on a staging account.\nNew decision: cap the ramp at 50%."}
          className="scroll-thin mt-2 block w-full resize-y rounded-xl border border-line-strong bg-ink px-3 py-2.5 font-mono text-[13px] leading-relaxed outline-none transition placeholder:text-faint focus:border-faint"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-xs text-faint">{text.trim().length.toLocaleString()} chars</p>
          <Button variant="primary" icon="loop" kbd="Ctrl ↵" onClick={submit} disabled={disabled} aria-disabled={tooShort} className={cx(tooShort && "opacity-50")}>
            Update brief to v{next}
          </Button>
        </div>
      </div>
    </section>
  );
}

function VersionList({ brief, selectedId, onSelect, runningNumber }: { brief: Brief; selectedId: string; onSelect: (id: string) => void; runningNumber: number | null }) {
  const [now] = useState(() => Date.now());
  return (
    <section className="no-print rounded-2xl border border-line bg-panel" aria-labelledby="versions-title">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 id="versions-title" className="flex items-center gap-2 text-sm font-semibold">
          <Icon name="history" className="text-faint" />
          Version history
        </h2>
        <span className="font-mono text-xs text-faint">{brief.versions.length}</span>
      </header>
      <ol className="p-2">
        {runningNumber !== null && (
          <li className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-muted">
            <span className="h-2 w-2 animate-pulse-dot rounded-full bg-accent" />v{runningNumber} generating…
          </li>
        )}
        {[...brief.versions].reverse().map((v) => {
          const active = v.id === selectedId && runningNumber === null;
          const live = v.metrics.passes.some((p) => p.engine === "fireworks");
          return (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => onSelect(v.id)}
                aria-current={active ? "true" : undefined}
                className={cx("flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-hover", active && "bg-hover")}
              >
                <span className={cx("mt-0.5 inline-flex h-5 min-w-7 items-center justify-center rounded-md px-1 font-mono text-[11px] font-medium", active ? "bg-accent text-accent-ink" : "bg-raised text-muted")}>v{v.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 text-[13px]">
                    <time dateTime={new Date(v.createdAt).toISOString()} title={formatDateTime(v.createdAt)}>
                      {formatDateTime(v.createdAt)}
                    </time>
                    <span className="text-xs text-faint">{formatRelativeTime(v.createdAt, now)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-faint">
                    {live ? "Fireworks" : "Local demo"} · {v.update ? `Update: ${v.update.replace(/\s+/g, " ")}` : "Initial brief"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function BriefView({ id, onRename }: { id: string; onRename: (brief: Brief) => void }) {
  const hydrated = useHydrated();
  const briefs = useBriefs();
  const activeRun = useRun();
  const run = activeRun?.briefId === id ? activeRun : null;
  const brief = briefs.find((b) => b.id === id);
  const [selected, setSelected] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(true);
  const [sharing, setSharing] = useState(false);

  const latest = brief?.versions[brief.versions.length - 1];
  const versionCount = brief?.versions.length ?? 0;
  const [seenCount, setSeenCount] = useState(versionCount);
  if (seenCount !== versionCount) {
    setSeenCount(versionCount);
    setSelected(null);
  }
  const version = brief?.versions.find((v) => v.id === selected) ?? latest;
  const index = brief && version ? brief.versions.indexOf(version) : -1;
  const previous = brief && index > 0 ? brief.versions[index - 1] : undefined;
  const running = Boolean(run && !run.error);

  const liveContent = run?.state?.content ?? EMPTY_CONTENT;
  const content = running ? liveContent : (version?.content ?? EMPTY_CONTENT);
  const diff = useMemo(() => (!running && showDiff && previous && version ? diffBriefs(previous.content, version.content) : null), [running, showDiff, previous, version]);
  const fullDiff = useMemo(() => (previous && version ? diffBriefs(previous.content, version.content) : null), [previous, version]);

  const commands = useRef<(command: string) => void>(() => {});
  useEffect(() => {
    commands.current = (command) => {
      if (!brief || !version || running) return;
      if (command === "copy-markdown") void copyMarkdown();
      if (command === "toggle-diff" && previous) setShowDiff((v) => !v);
      if (command === "prev-version" && index > 0) setSelected(brief.versions[index - 1].id);
      if (command === "next-version" && index < brief.versions.length - 1) setSelected(brief.versions[index + 1].id);
    };
  });
  useEffect(() => onCommand((command) => commands.current(command)), []);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-10 sm:px-6" role="status" aria-label="Loading brief">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }
  if (!brief && !run) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16 sm:px-6">
        <EmptyState
          icon="file"
          title="Brief not found"
          body="This brief is not in this browser's storage. Briefs are saved locally, so links only work on the device that created them."
          action={
            <Button variant="primary" icon="plus" onClick={() => navigate({ name: "new" })}>
              New brief
            </Button>
          }
        />
      </div>
    );
  }

  const title = brief?.title ?? run?.title ?? "Brief";
  const markdown = () => (brief && version ? briefToMarkdown(brief, version, previous) : "");
  async function copyMarkdown() {
    const ok = await copyText(markdown());
    toast(ok ? "Markdown copied to clipboard" : "Copy failed. Use Download instead.", ok ? "success" : "error");
  }
  const versionNumber = running ? run!.versionNumber : (version?.number ?? 1);
  const isLatest = version?.id === latest?.id;

  return (
    <div className="mx-auto w-full max-w-6xl animate-fade px-4 py-6 sm:px-6 sm:py-8">
      <header className="print-plain">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex items-center gap-2">
              <h1 className="wrap-anywhere text-xl font-semibold leading-tight tracking-tight sm:text-2xl">{title}</h1>
              {brief && !running && <IconButton icon="edit" label="Rename brief" className="no-print h-8 w-8" onClick={() => onRename(brief)} />}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <Badge tone="accent">v{versionNumber}</Badge>
              {running ? (
                <span className="flex items-center gap-1.5" role="status">
                  <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent" />
                  Generating…
                </span>
              ) : version ? (
                <>
                  <time dateTime={new Date(version.createdAt).toISOString()}>{formatDateTime(version.createdAt)}</time>
                  <span className="text-faint">·</span>
                  <span>{describeEngine(version.metrics)}</span>
                  {!isLatest && <Badge tone="warn">Older version</Badge>}
                </>
              ) : null}
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-1.5">
            {running ? (
              <Button icon="stop" onClick={cancelRun}>
                Cancel
              </Button>
            ) : (
              brief &&
              version && (
                <>
                  <Button size="sm" icon="copy" onClick={() => void copyMarkdown()}>
                    Copy Markdown
                  </Button>
                  <Button
                    size="sm"
                    icon="download"
                    onClick={() => {
                      downloadFile(exportFilename(brief, version), markdown());
                      toast(`Downloaded ${exportFilename(brief, version)}`, "success");
                    }}
                  >
                    .md
                  </Button>
                  <Button size="sm" icon="print" onClick={() => window.print()}>
                    Print
                  </Button>
                  <Button size="sm" icon="share" onClick={() => setSharing(true)}>
                    Share card
                  </Button>
                </>
              )
            )}
          </div>
        </div>
      </header>

      {run?.error && (
        <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          <p className="wrap-anywhere flex min-w-0 items-start gap-2 text-danger">
            <Icon name="alert" className="mt-0.5" />
            Generation failed: {run.error}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={cancelRun}>
              Dismiss
            </Button>
            <Button size="sm" variant="danger" icon="loop" onClick={retryRun}>
              Retry
            </Button>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {!running && previous && version && fullDiff && (
            <div className="no-print rounded-2xl border border-line bg-panel px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    <Icon name="diff" className="text-faint" />
                    Changes since v{previous.number}
                  </span>
                  <Badge tone="accent">{fullDiff.actionSummary.new} new</Badge>
                  <Badge tone="accent">{fullDiff.actionSummary.resolved} resolved</Badge>
                  <Badge tone="outline">{fullDiff.actionSummary.carried} carried forward</Badge>
                  {fullDiff.actionSummary.dropped > 0 && <Badge tone="danger">{fullDiff.actionSummary.dropped} dropped</Badge>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showDiff}
                  onClick={() => setShowDiff((v) => !v)}
                  className="flex items-center gap-2 text-[13px] text-muted transition hover:text-fg"
                >
                  Show changes
                  <span className={cx("relative h-5 w-9 rounded-full transition", showDiff ? "bg-accent" : "bg-line-strong")}>
                    <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-ink transition-all", showDiff ? "left-[18px]" : "left-0.5")} />
                  </span>
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">
                {fullDiff.totals.added} added · {fullDiff.totals.changed} changed · {fullDiff.totals.removed} removed across all sections
                {!fullDiff.hasChanges && " (nothing changed)"}
              </p>
              {version.update && (
                <details className="mt-2 text-sm">
                  <summary className="text-xs text-faint hover:text-fg">Update that produced v{version.number}</summary>
                  <pre className="scroll-thin wrap-anywhere mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-xs leading-relaxed text-muted">{version.update}</pre>
                </details>
              )}
            </div>
          )}

          <article aria-label={`Brief version ${versionNumber}`}>
            <BriefBody
              content={content}
              diff={diff}
              started={run?.state?.started ?? null}
              running={running}
              editable={!running && isLatest}
              onStatus={(actionId, status) => {
                if (!brief || !version) return;
                updateVersion(brief.id, version.id, (v) => ({ ...v, content: { ...v.content, actions: v.content.actions.map((a) => (a.id === actionId ? { ...a, status } : a)) } }));
              }}
            />
          </article>

          {brief && !running && isLatest && <LoopComposer brief={brief} disabled={Boolean(activeRun && !activeRun.error)} />}
          {brief && !running && !isLatest && latest && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel px-4 py-3 text-sm text-muted">
              You are viewing v{version?.number}. Updates are added to the latest version.
              <Button size="sm" onClick={() => setSelected(null)}>
                Go to v{latest.number}
              </Button>
            </div>
          )}
          <p className="print-only mt-6 text-xs">Generated with BriefLoop.</p>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start" aria-label="Run details">
          <SpeedPanel metrics={running ? (run?.state?.metrics ?? null) : (version?.metrics ?? null)} running={running} />
          {brief && <VersionList brief={brief} selectedId={version?.id ?? ""} onSelect={setSelected} runningNumber={running ? run!.versionNumber : null} />}
          {brief && !running && (
            <details className="no-print rounded-2xl border border-line bg-panel">
              <summary className="flex items-center justify-between px-4 py-3 text-sm font-semibold">
                <span className="flex items-center gap-2">
                  <Icon name="file" className="text-faint" />
                  Original input
                </span>
                <Icon name="chevron" className="text-faint" />
              </summary>
              <pre className="scroll-thin wrap-anywhere max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-line px-4 py-3 font-mono text-xs leading-relaxed text-muted">{brief.source.length > 20_000 ? `${brief.source.slice(0, 20_000)}\n\n… (${(brief.source.length - 20_000).toLocaleString()} more characters)` : brief.source}</pre>
            </details>
          )}
        </aside>
      </div>

      {sharing && brief && version && <ShareCardDialog brief={brief} version={version} onClose={() => setSharing(false)} />}
    </div>
  );
}
