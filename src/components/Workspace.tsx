"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { SAMPLES } from "@/lib/samples";
import { clearDraft, onCommand, setDraft, startGeneration, toast, useDraft, useSettings, useStatus } from "@/lib/store";
import { countStats, inferTitle, MAX_INPUT_CHARS, MIN_INPUT_CHARS, MODEL_SOURCE_BUDGET, normalizeInput } from "@/lib/text";
import { engineSummary } from "./EngineBadge";
import { Badge, Button, cx, Icon } from "./ui";

const MAX_FILE_BYTES = 1_000_000;
const ACCEPTED = /\.(txt|md|markdown|text)$/i;

export function Workspace() {
  const draft = useDraft();
  const status = useStatus();
  const settings = useSettings();
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const textId = useId();
  const titleId = useId();
  const errorId = useId();

  const stats = countStats(draft.text);
  const trimmedLength = draft.text.trim().length;
  const tooShort = trimmedLength > 0 && trimmedLength < MIN_INPUT_CHARS;
  const tooLong = draft.text.length > MAX_INPUT_CHARS;
  const large = !tooLong && draft.text.length > MODEL_SOURCE_BUDGET;
  const canGenerate = trimmedLength >= MIN_INPUT_CHARS && !tooLong;
  const engine = engineSummary(status, settings);
  const error = tooLong
    ? `That is ${stats.chars.toLocaleString()} characters. The limit is ${MAX_INPUT_CHARS.toLocaleString()}. Trim the input or split it into two briefs.`
    : tooShort
      ? `Add a little more. BriefLoop needs at least ${MIN_INPUT_CHARS} characters to find anything useful.`
      : "";

  const generate = () => {
    if (!canGenerate) {
      toast(error || "Paste some notes, upload a file or load a sample first.", "error");
      textRef.current?.focus();
      return;
    }
    void startGeneration({ title: draft.title, source: draft.text, sampleId: draft.sampleId });
  };
  const generateRef = useRef(generate);
  useEffect(() => {
    generateRef.current = generate;
  });
  useEffect(() => onCommand((command) => command === "generate" && generateRef.current()), []);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED.test(file.name) && !file.type.startsWith("text/")) {
      toast("Only .txt and .md files are supported.", "error");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast("That file is larger than 1 MB. Paste the relevant part instead.", "error");
      return;
    }
    try {
      const text = normalizeInput(await file.text());
      if (!text.trim()) {
        toast("That file is empty.", "error");
        return;
      }
      setDraft({ title: draft.title || file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), text });
      toast(`Loaded ${file.name}`, "success");
    } catch {
      toast("Could not read that file.", "error");
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void readFile(event.dataTransfer.files[0]);
  };

  return (
    <div className="mx-auto w-full max-w-5xl animate-fade px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New brief</h1>
          <p className="mt-1 text-sm text-muted">Paste anything messy: meeting notes, a chat export, a transcript, a status thread.</p>
        </div>
        <Badge tone={engine.live ? "accent" : "neutral"} title={engine.detail} className="h-7 rounded-full px-2.5 text-xs">
          Will run on: {engine.live ? "Fireworks" : "local demo engine"}
        </Badge>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Load a sample">
        <span className="mr-1 text-xs font-medium uppercase tracking-wider text-faint">Samples</span>
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={draft.sampleId === s.id}
            onClick={() => {
              setDraft({ title: "", text: s.source, sampleId: s.id });
              toast(`Loaded the ${s.label.toLowerCase()} sample`, "info");
            }}
            className={cx(
              "h-8 rounded-full border px-3 text-[13px] font-medium transition active:scale-[0.98]",
              draft.sampleId === s.id ? "border-accent/50 bg-accent/10 text-accent" : "border-line-strong bg-raised text-muted hover:border-faint hover:text-fg",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div
        className={cx("mt-4 overflow-hidden rounded-2xl border bg-panel transition", dragging ? "border-accent ring-2 ring-accent/30" : error ? "border-danger/50" : "border-line-strong focus-within:border-faint")}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <div className="border-b border-line px-4 py-2.5">
          <label htmlFor={titleId} className="sr-only">
            Brief title (optional)
          </label>
          <input
            id={titleId}
            value={draft.title}
            maxLength={120}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            placeholder={draft.text.trim() ? inferTitle(draft.text) : "Title (optional, inferred from your notes)"}
            className="w-full bg-transparent text-[15px] font-medium outline-none placeholder:text-faint"
          />
        </div>
        <label htmlFor={textId} className="sr-only">
          Source notes
        </label>
        <textarea
          id={textId}
          ref={textRef}
          value={draft.text}
          onChange={(event) => setDraft({ ...draft, text: event.target.value, sampleId: undefined })}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          spellCheck={false}
          placeholder={"Paste notes here, or drop a .txt / .md file.\n\nPriya: we need a go/no-go on the launch...\nMarcus will write the rollback runbook by Thursday.\nDecision: ship on the 15th at 25% of traffic."}
          className="scroll-thin block h-[46vh] min-h-64 w-full resize-y bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed outline-none placeholder:text-faint"
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-2.5">
          <p className="font-mono text-xs text-faint" aria-live="polite">
            <span className={cx(tooLong && "text-danger")}>{stats.chars.toLocaleString()} chars</span> · {stats.words.toLocaleString()} words · {stats.lines.toLocaleString()} lines
          </p>
          <div className="flex items-center gap-1">
            <input ref={fileRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ""; }} />
            <Button size="sm" variant="ghost" icon="upload" onClick={() => fileRef.current?.click()}>
              Upload .txt / .md
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="x"
              disabled={!draft.text && !draft.title}
              onClick={() => {
                clearDraft();
                textRef.current?.focus();
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-2 min-h-5 text-[13px]">
        {error ? (
          <p id={errorId} role="alert" className="flex items-start gap-1.5 text-danger">
            <Icon name="alert" className="mt-0.5" />
            {error}
          </p>
        ) : large ? (
          <p className="flex items-start gap-1.5 text-warn">
            <Icon name="alert" className="mt-0.5" />
            Large input. In live mode the middle of the text is condensed to fit the model context; the local demo engine reads all of it.
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-faint">{engine.detail}</p>
        <Button variant="primary" size="lg" icon="sparkle" kbd="Ctrl ↵" onClick={generate} aria-disabled={!canGenerate} className={cx("shrink-0", !canGenerate && "opacity-50")}>
          Generate brief
        </Button>
      </div>
    </div>
  );
}
