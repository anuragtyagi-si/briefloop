"use client";

import { useSyncExternalStore } from "react";
import type { ModelOption, ServerStatus } from "./fireworks/models";
import { DEFAULT_MODELS } from "./fireworks/models";
import { runGeneration, type RunState } from "./generate";
import { DEFAULT_SETTINGS, loadBriefs, loadSettings, sanitizeSettings, saveBriefs, saveSettings } from "./storage";
import { inferTitle, normalizeInput } from "./text";
import type { Brief, BriefVersion, GenerationInput, Settings } from "./types";

type Listener = () => void;

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    initial,
  };
}

function useStore<T>(store: ReturnType<typeof createStore<T>>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.initial);
}

/* ---------- routing (hash based, so it works on any static host) ---------- */

export type Route = { name: "home" } | { name: "new" } | { name: "history" } | { name: "brief"; id: string };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "").replace(/\/+$/, "");
  if (path === "new") return { name: "new" };
  if (path === "history") return { name: "history" };
  const brief = /^b\/([\w-]+)$/.exec(path);
  if (brief) return { name: "brief", id: brief[1] };
  return { name: "home" };
}

const routeStore = createStore<Route>({ name: "home" });

export function navigate(route: Route) {
  const hash = route.name === "home" ? "#/" : route.name === "brief" ? `#/b/${route.id}` : `#/${route.name}`;
  if (window.location.hash !== hash) window.location.hash = hash;
  else routeStore.set(parseRoute(hash));
  window.scrollTo({ top: 0 });
}

/* ---------- server status ---------- */

export type EngineStatus =
  | { state: "checking" }
  | { state: "live"; models: ModelOption[]; defaultModel: string; timeoutMs: number }
  | { state: "demo"; reason: "static" | "no-key" | "unreachable"; models: ModelOption[] };

const statusStore = createStore<EngineStatus>({ state: "checking" });
export const API_BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";

async function checkStatus() {
  if (IS_STATIC) {
    statusStore.set({ state: "demo", reason: "static", models: DEFAULT_MODELS });
    return;
  }
  try {
    const response = await fetch(`${API_BASE}/api/status`, { cache: "no-store" });
    if (!response.ok) throw new Error(String(response.status));
    const status = (await response.json()) as ServerStatus;
    statusStore.set(
      status.live
        ? { state: "live", models: status.models, defaultModel: status.defaultModel, timeoutMs: status.timeoutMs }
        : { state: "demo", reason: "no-key", models: status.models },
    );
  } catch {
    statusStore.set({ state: "demo", reason: "unreachable", models: DEFAULT_MODELS });
  }
}

/* ---------- toasts ---------- */

export interface Toast {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
  action?: { label: string; run: () => void };
}
const toastStore = createStore<Toast[]>([]);
let toastSeq = 0;

export function dismissToast(id: number) {
  toastStore.set(toastStore.get().filter((t) => t.id !== id));
}

export function toast(message: string, tone: Toast["tone"] = "info", action?: Toast["action"]) {
  const id = ++toastSeq;
  toastStore.set([...toastStore.get().slice(-3), { id, message, tone, action }]);
  window.setTimeout(() => dismissToast(id), action ? 8000 : 4000);
}

/* ---------- briefs + settings ---------- */

const briefsStore = createStore<Brief[]>([]);
const settingsStore = createStore<Settings>(DEFAULT_SETTINGS);
const hydratedStore = createStore(false);

function persistBriefs(next: Brief[]) {
  briefsStore.set(next);
  const { dropped, stored } = saveBriefs(window.localStorage, next);
  if (dropped > 0 && stored > 0) toast(`Browser storage is full. The ${dropped} oldest brief${dropped === 1 ? " was" : "s were"} not saved.`, "error");
  if (stored === 0 && next.length > 0) toast("Could not save to browser storage. This brief will be lost on reload.", "error");
}

export function updateSettings(patch: Partial<Settings>) {
  const next = sanitizeSettings({ ...settingsStore.get(), ...patch });
  settingsStore.set(next);
  saveSettings(window.localStorage, next);
}

export function renameBrief(id: string, title: string) {
  const clean = title.trim().slice(0, 120);
  if (!clean) return;
  persistBriefs(briefsStore.get().map((b) => (b.id === id ? { ...b, title: clean } : b)));
}

export function deleteBrief(id: string) {
  const removed = briefsStore.get().find((b) => b.id === id);
  persistBriefs(briefsStore.get().filter((b) => b.id !== id));
  if (removed) {
    toast(`Deleted "${removed.title}"`, "info", {
      label: "Undo",
      run: () => persistBriefs([...briefsStore.get().filter((b) => b.id !== removed.id), removed]),
    });
  }
}

export function updateVersion(briefId: string, versionId: string, update: (version: BriefVersion) => BriefVersion) {
  persistBriefs(
    briefsStore.get().map((b) => (b.id === briefId ? { ...b, versions: b.versions.map((v) => (v.id === versionId ? update(v) : v)) } : b)),
  );
}

/* ---------- workspace draft (kept in memory across navigation) ---------- */

export interface Draft {
  title: string;
  text: string;
  sampleId?: string;
}
const EMPTY_DRAFT: Draft = { title: "", text: "" };
const draftStore = createStore<Draft>(EMPTY_DRAFT);
export const setDraft = (draft: Draft) => draftStore.set(draft);
export const clearDraft = () => draftStore.set(EMPTY_DRAFT);

/** View-level commands triggered by global keyboard shortcuts. */
export type Command = "generate" | "copy-markdown" | "toggle-diff" | "focus-update" | "prev-version" | "next-version" | "focus-search";
export function sendCommand(command: Command) {
  window.dispatchEvent(new CustomEvent<Command>("briefloop:command", { detail: command }));
}
export function onCommand(handler: (command: Command) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<Command>).detail);
  window.addEventListener("briefloop:command", listener);
  return () => window.removeEventListener("briefloop:command", listener);
}

/* ---------- generation ---------- */

export interface ActiveRun {
  briefId: string;
  title: string;
  source: string;
  sampleId?: string;
  update: string;
  versionNumber: number;
  state: RunState | null;
  error?: string;
}

const runStore = createStore<ActiveRun | null>(null);
let runAbort: AbortController | null = null;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 13) : Math.random().toString(36).slice(2, 12);
}

export function resolveModel(settings: Settings, status: EngineStatus): string {
  if (status.state !== "live") return "";
  return settings.model || status.defaultModel;
}

export interface StartOptions {
  /** Existing brief to add a version to. Omit to create a new brief. */
  briefId?: string;
  title?: string;
  source?: string;
  sampleId?: string;
  update?: string;
}

export function cancelRun() {
  runAbort?.abort();
  runAbort = null;
  const run = runStore.get();
  runStore.set(null);
  if (run && run.versionNumber === 1) navigate({ name: "new" });
}

export async function startGeneration(options: StartOptions): Promise<void> {
  if (runStore.get() && !runStore.get()?.error) return;
  const settings = settingsStore.get();
  const status = statusStore.get();
  const existing = options.briefId ? briefsStore.get().find((b) => b.id === options.briefId) : undefined;
  const source = existing?.source ?? normalizeInput(options.source ?? "");
  const update = normalizeInput(options.update ?? "");
  const previous = existing?.versions[existing.versions.length - 1];
  const versionNumber = previous ? previous.number + 1 : 1;
  const briefId = existing?.id ?? newId();
  const title = existing?.title ?? (options.title?.trim() || inferTitle(source));
  const live = status.state === "live" && settings.engine === "auto";
  const input: GenerationInput = {
    source,
    update: update || undefined,
    previous: update ? previous?.content : undefined,
    versionNumber,
    length: settings.length,
    tone: settings.tone,
  };

  runAbort?.abort();
  const control = new AbortController();
  runAbort = control;
  const base: ActiveRun = { briefId, title, source, sampleId: existing?.sampleId ?? options.sampleId, update, versionNumber, state: null };
  runStore.set(base);
  navigate({ name: "brief", id: briefId });

  try {
    const result = await runGeneration({
      input,
      live,
      model: resolveModel(settings, status),
      temperature: settings.temperature,
      apiBase: API_BASE,
      signal: control.signal,
      timeoutMs: status.state === "live" ? status.timeoutMs : undefined,
      instant: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      onUpdate: (state) => {
        if (!control.signal.aborted) runStore.set({ ...base, state });
      },
    });
    if (control.signal.aborted) return;
    const now = Date.now();
    const version: BriefVersion = {
      id: newId(),
      number: versionNumber,
      createdAt: now,
      content: result.content,
      update,
      metrics: result.metrics,
      settings: { length: settings.length, tone: settings.tone, temperature: settings.temperature },
    };
    const brief: Brief = existing
      ? { ...existing, updatedAt: now, versions: [...existing.versions, version] }
      : { id: briefId, title: options.title?.trim() || result.content.title || title, createdAt: now, updatedAt: now, source, sampleId: options.sampleId, versions: [version] };
    persistBriefs([brief, ...briefsStore.get().filter((b) => b.id !== briefId)]);
    runStore.set(null);
    if (!existing) clearDraft();
    const fallbacks = result.metrics.passes.filter((p) => p.fallbackReason).length;
    if (fallbacks) toast(`${fallbacks} of ${result.metrics.passes.length} passes fell back to the local demo engine. See the speed panel.`, "error");
    else toast(versionNumber === 1 ? "Brief ready" : `Brief updated to v${versionNumber}`, "success");
  } catch (error) {
    if (control.signal.aborted) return;
    runStore.set({ ...base, error: error instanceof Error ? error.message : "Something went wrong while generating." });
  }
}

export function retryRun() {
  const run = runStore.get();
  if (!run) return;
  runStore.set(null);
  const exists = briefsStore.get().some((b) => b.id === run.briefId);
  void startGeneration(exists ? { briefId: run.briefId, update: run.update } : { title: run.title, source: run.source, sampleId: run.sampleId });
}

/* ---------- bootstrap + hooks ---------- */

let booted = false;
export function boot() {
  if (booted) return;
  booted = true;
  briefsStore.set(loadBriefs(window.localStorage));
  settingsStore.set(loadSettings(window.localStorage));
  routeStore.set(parseRoute(window.location.hash));
  hydratedStore.set(true);
  window.addEventListener("hashchange", () => routeStore.set(parseRoute(window.location.hash)));
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith("briefloop:")) {
      briefsStore.set(loadBriefs(window.localStorage));
      settingsStore.set(loadSettings(window.localStorage));
    }
  });
  void checkStatus();
}

export const useRoute = () => useStore(routeStore);
export const useStatus = () => useStore(statusStore);
export const useToasts = () => useStore(toastStore);
export const useBriefs = () => useStore(briefsStore);
export const useSettings = () => useStore(settingsStore);
export const useHydrated = () => useStore(hydratedStore);
export const useRun = () => useStore(runStore);
export const useDraft = () => useStore(draftStore);
