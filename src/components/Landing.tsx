"use client";

import { useMemo } from "react";
import { buildDemoBrief } from "@/lib/demo/engine";
import { PASS_LABELS } from "@/lib/protocol";
import { SAMPLES } from "@/lib/samples";
import { navigate, setDraft, startGeneration, useBriefs } from "@/lib/store";
import { countStats } from "@/lib/text";
import { PASS_IDS } from "@/lib/types";
import { EngineBadge } from "./EngineBadge";
import { Badge, Button, Icon, type IconName } from "./ui";

const LOOP_STEPS: Array<{ title: string; body: string; icon: IconName }> = [
  { title: "Brief", body: "Notes, chats and transcripts become a TL;DR and key points.", icon: "file" },
  { title: "Decisions", body: "What was actually decided, by whom and why.", icon: "gavel" },
  { title: "Actions", body: "Owner, due date, priority and status for every task.", icon: "list" },
  { title: "Follow-up", body: "Paste what happened next. A reply, a standup, a thread.", icon: "mail" },
  { title: "Updated brief", body: "A new version with a diff: resolved, carried forward, new.", icon: "loop" },
];

const FEATURES: Array<{ title: string; body: string; icon: IconName }> = [
  {
    title: "Five passes, in parallel",
    body: "Summary, decisions, actions, risks and the follow-up draft are separate Fireworks calls that stream at the same time. You watch each one finish.",
    icon: "bolt",
  },
  {
    title: "Honest speed numbers",
    body: "Time to first token, total latency and tokens per second are measured on real Fireworks calls only. Demo mode shows no latency numbers at all.",
    icon: "cpu",
  },
  {
    title: "A brief that stays alive",
    body: "Each update creates a new version. Actions keep their identity, so you see what closed, what slipped and what is new.",
    icon: "loop",
  },
  {
    title: "Leaves the tool cleanly",
    body: "Copy as Markdown, download a .md file, print a clean page, or share a summary card. History stays in your browser.",
    icon: "share",
  },
];

export function Landing() {
  const briefs = useBriefs();
  const sample = SAMPLES[0];
  const preview = useMemo(() => buildDemoBrief({ source: sample.source, versionNumber: 1, length: "standard", tone: "crisp" }), [sample]);
  const runDemo = (id: string) => {
    const s = SAMPLES.find((x) => x.id === id) ?? sample;
    void startGeneration({ source: s.source, sampleId: s.id });
  };

  return (
    <div className="relative">
      <div className="backdrop-grid pointer-events-none absolute inset-x-0 top-0 h-[640px]" aria-hidden="true" />

      <section className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 flex animate-rise flex-wrap items-center justify-center gap-2">
            <Badge tone="outline" className="h-7 rounded-full px-2.5 text-xs">
              <Icon name="bolt" width={12} height={12} className="text-accent" />
              Built on Fireworks AI ultra-fast inference
            </Badge>
            <EngineBadge />
          </div>
          <h1 className="animate-rise text-balance text-[2.1rem] font-semibold leading-[1.08] tracking-tight sm:text-6xl">
            Messy notes in. <span className="text-accent">Decision-ready brief</span> out.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl animate-rise text-pretty text-base text-muted sm:text-lg">
            BriefLoop reads meeting notes, chat logs and scattered updates and returns the decisions, owners, risks and a follow-up you can send. Then it keeps the brief alive as
            things change.
          </p>
          <div className="mt-8 flex animate-rise flex-col items-center justify-center gap-3 sm:flex-row">
            <Button variant="primary" size="lg" icon="sparkle" onClick={() => runDemo(sample.id)} className="w-full sm:w-auto">
              Run the demo
            </Button>
            <Button size="lg" icon="plus" onClick={() => navigate({ name: "new" })} className="w-full sm:w-auto">
              Paste your own notes
            </Button>
          </div>
          <p className="mt-4 text-xs text-faint">No sign-up, no setup. The demo runs on a realistic product meeting and takes one click.</p>
        </div>

        {/* Before / after preview, computed live from the first sample by the local engine. */}
        <div className="mx-auto mt-14 grid max-w-5xl animate-rise gap-4 lg:grid-cols-[0.9fr_auto_1.1fr] lg:items-center">
          <figure className="overflow-hidden rounded-2xl border border-line bg-panel">
            <figcaption className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs text-faint">
              <span className="font-mono">checkout-sync-notes.md</span>
              <span>{countStats(sample.source).words} words</span>
            </figcaption>
            <pre className="scroll-thin h-64 overflow-hidden whitespace-pre-wrap px-4 py-3 font-mono text-[12px] leading-relaxed text-muted [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
              {sample.source.split("\n").slice(2, 16).join("\n")}
            </pre>
          </figure>
          <div className="flex items-center justify-center text-accent" aria-hidden="true">
            <span className="inline-flex h-10 w-10 rotate-90 items-center justify-center rounded-full border border-accent/40 bg-accent/10 lg:rotate-0">
              <Icon name="arrow" />
            </span>
          </div>
          <figure className="overflow-hidden rounded-2xl border border-line-strong bg-panel shadow-[0_30px_80px_-40px_rgba(200,245,96,0.25)]">
            <figcaption className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5 text-xs text-faint">
              <span className="truncate font-medium text-fg">{preview.title}</span>
              <Badge tone="accent">Brief v1</Badge>
            </figcaption>
            <div className="space-y-3 px-4 py-3 text-[13px]">
              <p className="text-fg">{preview.tldr}</p>
              <div>
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">Decisions</p>
                <ul className="space-y-1">
                  {preview.decisions.slice(0, 2).map((d) => (
                    <li key={d.id} className="flex gap-2 text-muted">
                      <Icon name="check" className="mt-0.5 text-accent" />
                      <span className="line-clamp-2">{d.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">Actions</p>
                <ul className="space-y-1.5">
                  {preview.actions.slice(0, 3).map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3">
                      <span className="truncate text-muted">{a.task}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Badge>{a.owner}</Badge>
                        {a.due && <Badge tone="outline">{a.due}</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6" aria-labelledby="loop-heading">
        <h2 id="loop-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          The loop
        </h2>
        <p className="mt-2 max-w-2xl text-muted">A brief is out of date the moment the meeting ends. BriefLoop treats it as a living document with versions.</p>
        <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {LOOP_STEPS.map((step, i) => (
            <li key={step.title} className="group relative rounded-xl border border-line bg-panel p-4 transition hover:border-line-strong">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <Icon name={step.icon} />
                </span>
                <span className="font-mono text-xs text-faint">0{i + 1}</span>
              </div>
              <h3 className="text-sm font-semibold">{step.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6" aria-labelledby="speed-heading">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-start">
          <div>
            <h2 id="speed-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Speed you can see, numbers you can trust
            </h2>
            <p className="mt-2 text-muted">
              With a Fireworks key on the server, every brief is five streaming calls running side by side. Without one, a deterministic local engine fills in so you can test every
              flow, and it is always labelled as such.
            </p>
            <ul className="mt-6 space-y-2" aria-label="Extraction passes">
              {PASS_IDS.map((pass, i) => (
                <li key={pass} className="flex items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2">
                  <span className="w-24 shrink-0 text-[13px] font-medium">{PASS_LABELS[pass]}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
                    <span className="block h-full rounded-full bg-accent/70" style={{ width: `${[100, 82, 94, 70, 58][i]}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-faint">Illustration of the parallel passes, not a measurement.</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-xl border border-line bg-panel p-5">
                <span className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-accent">
                  <Icon name={f.icon} />
                </span>
                <h3 className="text-sm font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{f.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6" aria-labelledby="samples-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="samples-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Try a sample
            </h2>
            <p className="mt-2 text-muted">Three realistic inputs, each with scripted follow-up updates so you can run the whole loop.</p>
          </div>
          {briefs.length > 0 && (
            <Button icon="history" onClick={() => navigate({ name: "history" })}>
              Your briefs ({briefs.length})
            </Button>
          )}
        </div>
        <ul className="mt-8 grid gap-4 md:grid-cols-3">
          {SAMPLES.map((s) => (
            <li key={s.id} className="flex flex-col rounded-xl border border-line bg-panel p-5 transition hover:border-line-strong">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{s.label}</h3>
                <Badge tone="outline">{s.kind}</Badge>
              </div>
              <p className="mt-2 flex-1 text-[13px] leading-relaxed text-muted">{s.blurb}</p>
              <p className="mt-3 text-xs text-faint">
                {countStats(s.source).words} words · {s.followUps.length} follow-up updates
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" size="sm" icon="sparkle" onClick={() => runDemo(s.id)} aria-label={`Generate a brief from the ${s.label} sample`}>
                  Generate brief
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Open the ${s.label} sample in the workspace`}
                  onClick={() => {
                    setDraft({ title: "", text: s.source, sampleId: s.id });
                    navigate({ name: "new" });
                  }}
                >
                  Open in workspace
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>BriefLoop · built for the Fireworks Ultra-fast Buildathon.</p>
          <p>Briefs are stored only in this browser. Live mode sends your text to Fireworks AI through the app server.</p>
        </div>
      </footer>
    </div>
  );
}
