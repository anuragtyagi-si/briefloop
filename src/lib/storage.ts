import type { Brief, Settings } from "./types";

export const BRIEFS_KEY = "briefloop:v1:briefs";
export const SETTINGS_KEY = "briefloop:v1:settings";
export const MAX_STORED_BRIEFS = 50;

export const DEFAULT_SETTINGS: Settings = {
  engine: "auto",
  model: "",
  temperature: 0.2,
  length: "standard",
  tone: "crisp",
};

/** Minimal Storage surface so the helpers can be unit tested without a browser. */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function isBrief(value: unknown): value is Brief {
  if (!value || typeof value !== "object") return false;
  const b = value as Partial<Brief>;
  return (
    typeof b.id === "string" &&
    typeof b.title === "string" &&
    typeof b.source === "string" &&
    typeof b.createdAt === "number" &&
    Array.isArray(b.versions) &&
    b.versions.length > 0 &&
    b.versions.every((v) => v && typeof v.id === "string" && typeof v.number === "number" && v.content && Array.isArray(v.content.actions) && v.metrics && Array.isArray(v.metrics.passes))
  );
}

export function loadBriefs(storage: StorageLike): Brief[] {
  try {
    const raw = storage.getItem(BRIEFS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isBrief).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/**
 * Persists briefs, newest first. If the browser quota is exceeded the oldest briefs are
 * dropped until the write succeeds. Returns how many briefs were actually stored.
 */
export function saveBriefs(storage: StorageLike, briefs: Brief[]): { stored: number; dropped: number } {
  let list = [...briefs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_STORED_BRIEFS);
  const initial = briefs.length;
  for (;;) {
    try {
      storage.setItem(BRIEFS_KEY, JSON.stringify(list));
      return { stored: list.length, dropped: initial - list.length };
    } catch {
      if (list.length <= 1) return { stored: 0, dropped: initial };
      list = list.slice(0, list.length - 1);
    }
  }
}

export function loadSettings(storage: StorageLike): Settings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(storage: StorageLike, settings: Settings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings are a convenience; ignore quota errors.
  }
}

export function sanitizeSettings(value: unknown): Settings {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Settings>;
  const temperature = typeof v.temperature === "number" && Number.isFinite(v.temperature) ? Math.min(1, Math.max(0, v.temperature)) : DEFAULT_SETTINGS.temperature;
  return {
    engine: v.engine === "demo" ? "demo" : "auto",
    model: typeof v.model === "string" ? v.model.trim().slice(0, 200) : "",
    temperature,
    length: v.length === "short" || v.length === "detailed" ? v.length : "standard",
    tone: v.tone === "executive" || v.tone === "friendly" ? v.tone : "crisp",
  };
}

export type HistoryFilter = "all" | "open" | "looped" | "fireworks" | "demo";

export function filterBriefs(briefs: Brief[], query: string, filter: HistoryFilter): Brief[] {
  const q = query.trim().toLowerCase();
  return briefs.filter((brief) => {
    const latest = brief.versions[brief.versions.length - 1];
    if (filter === "open" && !latest.content.actions.some((a) => a.status !== "done")) return false;
    if (filter === "looped" && brief.versions.length < 2) return false;
    if (filter === "fireworks" && !latest.metrics.passes.some((p) => p.engine === "fireworks")) return false;
    if (filter === "demo" && latest.metrics.passes.some((p) => p.engine === "fireworks")) return false;
    if (!q) return true;
    const haystack = [brief.title, latest.content.title, latest.content.tldr, ...latest.content.actions.map((a) => `${a.task} ${a.owner}`), ...latest.content.decisions.map((d) => d.text)]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((word) => haystack.includes(word));
  });
}
