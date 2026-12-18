import { describe, expect, it } from "vitest";
import { buildDemoBrief } from "./demo/engine";
import { diffBriefs, diffList, summarizeActionLoop } from "./diff";
import { briefToMarkdown, describeEngine, exportFilename, shareSummary } from "./markdown";
import { SAMPLES } from "./samples";
import { filterBriefs, loadBriefs, sanitizeSettings, saveBriefs, BRIEFS_KEY, type StorageLike } from "./storage";
import { EMPTY_CONTENT, type ActionItem, type Brief, type BriefContent, type BriefVersion, type RunMetrics } from "./types";

const act = (id: string, task: string, status: ActionItem["status"] = "open", owner = "Ana"): ActionItem => ({ id, task, owner, due: "", priority: "medium", status });
const content = (over: Partial<BriefContent>): BriefContent => ({ ...EMPTY_CONTENT, ...over });

describe("diffList", () => {
  const opts = { key: (s: string) => s, text: (s: string) => s, fields: [["text", (s: string) => s] as [string, (s: string) => string]] };
  it("classifies added, removed, changed and unchanged items", () => {
    const d = diffList(["Ship the billing export", "Hire a designer", "Old item about nothing"], ["Ship the billing export", "Hire a senior designer", "Totally new thing"], opts);
    expect(d.map((x) => x.kind)).toEqual(["unchanged", "changed", "added", "removed"]);
    expect(d[1].before).toBe("Hire a designer");
    expect(d[3].before).toBe("Old item about nothing");
  });
  it("handles empty lists", () => {
    expect(diffList([], [], opts)).toEqual([]);
    expect(diffList(["a b c"], [], opts)[0].kind).toBe("removed");
  });
});

describe("diffBriefs", () => {
  it("reports no changes for identical briefs", () => {
    const c = content({ tldr: "Same", actions: [act("a1", "Write the runbook")] });
    const d = diffBriefs(c, structuredClone(c));
    expect(d.hasChanges).toBe(false);
    expect(d.actionSummary.carried).toBe(1);
  });

  it("classifies actions as new, resolved, carried, closed and dropped", () => {
    const before = content({
      actions: [act("a1", "Write the runbook"), act("a2", "Train support"), act("a3", "Send plan", "done"), act("a4", "Rename the repo")],
    });
    const after = content({
      actions: [act("a1", "Write the runbook", "done"), act("a2", "Train support", "blocked"), act("a3", "Send plan", "done"), act("a5", "Profile the endpoint")],
    });
    const d = diffBriefs(before, after);
    expect(d.actions.map((a) => a.loop)).toEqual(["resolved", "carried", "closed", "new", "dropped"]);
    expect(d.actions[1]).toMatchObject({ kind: "changed", fields: ["status"] });
    expect(d.actionSummary).toEqual({ new: 1, resolved: 1, carried: 1, closed: 1, dropped: 1 });
    expect(summarizeActionLoop(d.actionSummary)).toBe("1 new, 1 resolved, 1 carried forward, 1 dropped");
    expect(d.totals).toEqual({ added: 1, removed: 1, changed: 2 });
  });

  it("matches a reworded action instead of reporting remove + add", () => {
    const d = diffBriefs(content({ actions: [act("x", "Write the rollback runbook for checkout")] }), content({ actions: [act("y", "Write the rollback runbook for checkout v2", "open", "Marcus")] }));
    expect(d.actions).toHaveLength(1);
    expect(d.actions[0]).toMatchObject({ kind: "changed", loop: "carried" });
    expect(d.actions[0].fields).toEqual(["task", "owner"]);
  });

  it("tracks the sample loop end to end", () => {
    const s = SAMPLES[0];
    const v1 = buildDemoBrief({ source: s.source, versionNumber: 1, length: "standard", tone: "crisp" });
    const v2 = buildDemoBrief({ source: s.source, update: s.followUps[0], previous: v1, versionNumber: 2, length: "standard", tone: "crisp" });
    const d = diffBriefs(v1, v2);
    expect(d.actionSummary.resolved).toBe(3);
    expect(d.actionSummary.new).toBe(2);
    expect(d.actionSummary.carried).toBe(3);
    expect(d.actionSummary.dropped).toBe(0);
    expect(d.decisions.filter((x) => x.kind === "added")).toHaveLength(1);
    expect(d.questions.some((x) => x.kind === "removed")).toBe(true);
    expect(d.tldr.changed).toBe(true);
  });
});

const demoMetrics: RunMetrics = { engine: "demo", startedAt: 0, wallMs: 1, passes: [{ pass: "summary", engine: "demo", status: "done", chars: 1 }] };
function makeBrief(id: string, title: string, c: BriefContent, extra: Partial<BriefVersion> = {}, updatedAt = 1): Brief {
  const v: BriefVersion = { id: `${id}-v1`, number: 1, createdAt: 1700000000000, content: { ...c, title }, update: "", metrics: demoMetrics, settings: { length: "standard", tone: "crisp", temperature: 0.2 }, ...extra };
  return { id, title, createdAt: 1, updatedAt, source: "source", versions: [v] };
}

describe("markdown export", () => {
  const c = content({
    tldr: "We launch.",
    keyPoints: ["Point A"],
    decisions: [{ id: "d", text: "Launch", owner: "Priya", rationale: "Holiday traffic" }],
    actions: [act("a", "Write | pipe", "in_progress", "Marcus")],
    risks: [{ id: "r", text: "No rollback", severity: "high", mitigation: "Checkpoint", kind: "blocker" }],
    questions: [{ id: "q", text: "Who is on call?", owner: "" }],
    followUp: "Subject: Hi\n\nBody",
  });
  const brief = makeBrief("b1", "Launch: sync / v2", c);

  it("renders every section and labels the engine honestly", () => {
    const md = briefToMarkdown(brief, brief.versions[0]);
    for (const h of ["# Launch: sync / v2", "## TL;DR", "## Key points", "## Decisions", "## Action items", "## Risks and blockers", "## Open questions", "## Follow-up message draft"]) expect(md).toContain(h);
    expect(md).toContain("| In progress | Write \\| pipe | Marcus | — | medium |");
    expect(md).toContain("Local demo engine");
    expect(md).not.toMatch(/Fireworks AI ·/);
    expect(md).toContain("> Subject: Hi");
  });

  it("includes a change section when a previous version is given", () => {
    const v2: BriefVersion = { ...brief.versions[0], id: "v2", number: 2, content: { ...c, title: brief.title, actions: [act("a", "Write | pipe", "done", "Marcus"), act("n", "New task")] } };
    const md = briefToMarkdown(brief, v2, brief.versions[0]);
    expect(md).toContain("## What changed since v1");
    expect(md).toContain("1 new, 1 resolved");
  });

  it("describes mixed and live runs", () => {
    const live: RunMetrics = { engine: "fireworks", model: "accounts/fireworks/models/x-model", startedAt: 0, wallMs: 1, passes: [{ pass: "summary", engine: "fireworks", status: "done", chars: 1 }, { pass: "actions", engine: "demo", status: "done", chars: 1, fallbackReason: "timeout" }] };
    expect(describeEngine(live)).toContain("1/2 passes");
    expect(describeEngine({ ...live, passes: [live.passes[0]] })).toBe("Fireworks AI · x-model");
  });

  it("builds a filename and a share summary", () => {
    expect(exportFilename(brief, brief.versions[0])).toBe("launch-sync-v2-v1.md");
    const share = shareSummary(brief, brief.versions[0]);
    expect(share).toContain("We launch.");
    expect(share).toContain("Marcus: Write | pipe");
  });
});

describe("storage", () => {
  function memory(limit = Infinity): StorageLike & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        if (v.length > limit) throw new Error("QuotaExceededError");
        data.set(k, v);
      },
      removeItem: (k) => void data.delete(k),
    };
  }
  const a = makeBrief("a", "Alpha launch", content({ actions: [act("1", "Ship it", "open", "Zed")] }), {}, 2);
  const b = makeBrief("b", "Beta retro", content({ actions: [act("2", "Done thing", "done")] }), {}, 5);

  it("round-trips briefs newest first", () => {
    const s = memory();
    expect(saveBriefs(s, [a, b])).toEqual({ stored: 2, dropped: 0 });
    expect(loadBriefs(s).map((x) => x.id)).toEqual(["b", "a"]);
  });

  it("survives corrupt or foreign data", () => {
    const s = memory();
    s.data.set(BRIEFS_KEY, "{not json");
    expect(loadBriefs(s)).toEqual([]);
    s.data.set(BRIEFS_KEY, JSON.stringify([{ id: 1 }, a]));
    expect(loadBriefs(s).map((x) => x.id)).toEqual(["a"]);
  });

  it("drops the oldest briefs when the quota is exceeded", () => {
    const s = memory(JSON.stringify([b]).length + 10);
    expect(saveBriefs(s, [a, b])).toEqual({ stored: 1, dropped: 1 });
    expect(loadBriefs(s).map((x) => x.id)).toEqual(["b"]);
  });

  it("filters and searches", () => {
    expect(filterBriefs([a, b], "", "open").map((x) => x.id)).toEqual(["a"]);
    expect(filterBriefs([a, b], "retro", "all").map((x) => x.id)).toEqual(["b"]);
    expect(filterBriefs([a, b], "zed ship", "all").map((x) => x.id)).toEqual(["a"]);
    expect(filterBriefs([a, b], "", "looped")).toEqual([]);
    expect(filterBriefs([a, b], "", "fireworks")).toEqual([]);
    expect(filterBriefs([a, b], "", "demo")).toHaveLength(2);
  });

  it("sanitizes settings", () => {
    expect(sanitizeSettings({ engine: "x", temperature: 9, length: "huge", tone: "friendly", model: 4 })).toEqual({ engine: "auto", model: "", temperature: 1, length: "standard", tone: "friendly" });
  });
});
