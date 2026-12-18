"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLES } from "@/lib/samples";
import { boot, navigate, sendCommand, startGeneration, useBriefs, useRoute, useRun } from "@/lib/store";
import type { Brief } from "@/lib/types";
import { BriefView } from "./BriefView";
import { DeleteDialog, RenameDialog, SettingsDialog, ShortcutsDialog } from "./Dialogs";
import { EngineBadge } from "./EngineBadge";
import { HistoryView } from "./HistoryView";
import { Landing } from "./Landing";
import { Workspace } from "./Workspace";
import { Button, cx, IconButton, Logo, Toaster } from "./ui";

type Dialog = { type: "settings" } | { type: "shortcuts" } | { type: "rename"; brief: Brief } | { type: "delete"; brief: Brief } | null;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function App() {
  const route = useRoute();
  const briefs = useBriefs();
  const run = useRun();
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useRef({ route, dialog, briefs });
  useEffect(() => {
    state.current = { route, dialog, briefs };
  });

  useEffect(() => {
    boot();
    const onKey = (event: KeyboardEvent) => {
      const { route: r, dialog: d, briefs: list } = state.current;
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        if (d) return;
        event.preventDefault();
        sendCommand("generate");
        return;
      }
      if (d || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };
      if (key === "?") run(() => setDialog({ type: "shortcuts" }));
      else if (key === ",") run(() => setDialog({ type: "settings" }));
      else if (key === "n") run(() => navigate({ name: "new" }));
      else if (key === "h") run(() => navigate({ name: "history" }));
      else if (key === "d") run(() => void startGeneration({ source: SAMPLES[0].source, sampleId: SAMPLES[0].id }));
      else if (key === "/" && r.name === "history") run(() => sendCommand("focus-search"));
      else if (r.name === "brief") {
        if (key === "u") run(() => sendCommand("focus-update"));
        else if (key === "v") run(() => sendCommand("toggle-diff"));
        else if (key === "c") run(() => sendCommand("copy-markdown"));
        else if (key === "[") run(() => sendCommand("prev-version"));
        else if (key === "]") run(() => sendCommand("next-version"));
        else if (key === "r" && list.some((b) => b.id === r.id)) run(() => setDialog({ type: "rename", brief: list.find((b) => b.id === r.id)! }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const brief = route.name === "brief" ? briefs.find((b) => b.id === route.id) : undefined;
    document.title = brief ? `${brief.title} · BriefLoop` : route.name === "history" ? "Your briefs · BriefLoop" : route.name === "new" ? "New brief · BriefLoop" : "BriefLoop · Messy notes in, decision-ready brief out";
  }, [route, briefs]);

  const navItem = (name: "new" | "history", label: string) => (
    <a
      href={`#/${name}`}
      aria-current={route.name === name ? "page" : undefined}
      className={cx("rounded-lg px-2.5 py-1.5 text-sm font-medium transition hover:bg-hover hover:text-fg", route.name === name ? "bg-hover text-fg" : "text-muted")}
    >
      {label}
      {name === "history" && briefs.length > 0 && <span className="ml-1.5 font-mono text-xs text-faint">{briefs.length}</span>}
    </a>
  );

  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <header className="no-print sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-3 sm:gap-2 sm:px-6">
          <a href="#/" aria-label="BriefLoop home" className="mr-1 rounded-lg px-1 py-1 sm:mr-3">
            <Logo className="text-[15px]" />
          </a>
          <nav aria-label="Primary" className="flex items-center gap-0.5">
            {navItem("new", "New")}
            {navItem("history", "History")}
          </nav>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5">
            <span className="hidden min-[420px]:inline-flex">
              <EngineBadge onClick={() => setDialog({ type: "settings" })} />
            </span>
            {run && !run.error && route.name !== "brief" && (
              <Button size="sm" variant="ghost" onClick={() => navigate({ name: "brief", id: run.briefId })}>
                Generating…
              </Button>
            )}
            <span className="hidden sm:inline-flex">
              <IconButton icon="keyboard" label="Keyboard shortcuts (?)" onClick={() => setDialog({ type: "shortcuts" })} />
            </span>
            <IconButton icon="settings" label="Settings (,)" onClick={() => setDialog({ type: "settings" })} />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {route.name === "home" && <Landing />}
        {route.name === "new" && <Workspace />}
        {route.name === "history" && <HistoryView onRename={(brief) => setDialog({ type: "rename", brief })} onDelete={(brief) => setDialog({ type: "delete", brief })} />}
        {route.name === "brief" && <BriefView key={route.id} id={route.id} onRename={(brief) => setDialog({ type: "rename", brief })} />}
      </main>

      {dialog?.type === "settings" && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog?.type === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog?.type === "rename" && <RenameDialog brief={dialog.brief} onClose={() => setDialog(null)} />}
      {dialog?.type === "delete" && <DeleteDialog brief={dialog.brief} currentBriefId={route.name === "brief" ? route.id : null} onClose={() => setDialog(null)} />}
      <Toaster />
    </>
  );
}
