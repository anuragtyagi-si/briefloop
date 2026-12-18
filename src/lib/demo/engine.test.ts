import { describe, expect, it } from "vitest";
import { parsePass } from "../protocol";
import { SAMPLES } from "../samples";
import { condenseForModel, countStats, MODEL_SOURCE_BUDGET } from "../text";
import type { BriefContent, GenerationInput } from "../types";
import { buildDemoBrief, demoPassOutput } from "./engine";

const base = { versionNumber: 1, length: "standard", tone: "crisp" } as const;
const product = SAMPLES[0];

function loop(sampleIndex: number): BriefContent[] {
  const sample = SAMPLES[sampleIndex];
  const versions = [buildDemoBrief({ ...base, source: sample.source })];
  sample.followUps.forEach((update, i) => {
    versions.push(buildDemoBrief({ ...base, source: sample.source, update, previous: versions[i], versionNumber: i + 2 }));
  });
  return versions;
}
const action = (c: BriefContent, re: RegExp) => c.actions.find((a) => re.test(a.task));

describe("demo engine: first brief", () => {
  const brief = buildDemoBrief({ ...base, source: product.source });

  it("is deterministic", () => {
    expect(buildDemoBrief({ ...base, source: product.source })).toEqual(brief);
  });

  it("extracts decisions, actions with owners and due dates, risks and questions", () => {
    expect(brief.title).toBe("Checkout v2 launch sync");
    expect(brief.decisions.map((d) => d.text).join("\n")).toMatch(/Launch Checkout v2 on Dec 15/);
    expect(action(brief, /feature-flag fallback/)).toMatchObject({ owner: "Marcus", due: "Thursday", status: "open" });
    expect(action(brief, /rollback runbook/)).toMatchObject({ owner: "Marcus", priority: "high" });
    expect(action(brief, /cosmetic QA/)).toMatchObject({ owner: "Dana", due: "Monday", priority: "low" });
    expect(brief.actions).toHaveLength(6);
    expect(brief.risks.length).toBeGreaterThanOrEqual(2);
    expect(brief.questions.map((q) => q.text)).toContain("Who is on call during the ramp on Dec 16 and 17?");
    expect(brief.tldr.length).toBeGreaterThan(20);
    expect(brief.followUp).toMatch(/^Subject: /);
  });

  it("only uses wording that exists in the source", () => {
    for (const a of brief.actions) if (a.owner) expect(product.source).toContain(a.owner);
    for (const p of brief.keyPoints) expect(product.source).toContain(p.replace(/\.$/, "").slice(0, 40));
  });

  it("does not report questions that were answered in the conversation", () => {
    const texts = brief.questions.map((q) => q.text).join("\n");
    expect(texts).not.toMatch(/fall back to the old payment sheet/);
  });

  it("applies the length setting", () => {
    const short = buildDemoBrief({ ...base, length: "short", source: product.source });
    const detailed = buildDemoBrief({ ...base, length: "detailed", source: product.source });
    expect(short.keyPoints.length).toBeLessThan(detailed.keyPoints.length);
    expect(short.tldr.length).toBeLessThanOrEqual(detailed.tldr.length);
  });

  it("applies the tone setting", () => {
    const crisp = buildDemoBrief({ ...base, source: product.source });
    const friendly = buildDemoBrief({ ...base, tone: "friendly", source: product.source });
    expect(friendly.followUp).not.toBe(crisp.followUp);
  });

  it("emits the same protocol the Fireworks passes use", () => {
    const input: GenerationInput = { ...base, source: product.source };
    const parsed = parsePass("actions", demoPassOutput("actions", input));
    expect(parsed.actions).toEqual(buildDemoBrief(input).actions);
  });

  it("handles every sample and plain unstructured prose", () => {
    for (const sample of SAMPLES) {
      const b = buildDemoBrief({ ...base, source: sample.source });
      expect(b.actions.length).toBeGreaterThanOrEqual(4);
      expect(b.decisions.length).toBeGreaterThanOrEqual(2);
      expect(b.risks.length).toBeGreaterThanOrEqual(1);
    }
    const prose = buildDemoBrief({ ...base, source: "We met about the website. Nothing was settled and the weather was nice. The homepage has 3 sections." });
    expect(prose.actions).toHaveLength(0);
    expect(prose.keyPoints.length).toBeGreaterThan(0);
  });
});

describe("demo engine: the loop", () => {
  const [v1, v2, v3] = loop(0);

  it("carries actions forward with stable ids", () => {
    for (const a of v1.actions) expect(v2.actions.find((x) => x.id === a.id)).toBeDefined();
  });

  it("marks actions done, blocked and in progress from the update", () => {
    expect(action(v2, /feature-flag fallback/)?.status).toBe("done");
    expect(action(v2, /share of orders/)?.status).toBe("done");
    expect(action(v2, /launch plan/)?.status).toBe("done");
    expect(action(v2, /support training/)?.status).toBe("blocked");
    expect(action(v2, /rollback runbook/)?.status).toBe("open");
    expect(action(v3, /rollback runbook/)?.status).toBe("done");
    expect(action(v3, /support training/)?.status).toBe("in_progress");
    expect(action(v3, /cosmetic QA/)?.status).toBe("in_progress");
  });

  it("adds new actions, decisions and risks", () => {
    expect(action(v2, /caching fix/)).toMatchObject({ owner: "Marcus", due: "Monday", priority: "high" });
    expect(v2.decisions.length).toBe(v1.decisions.length + 1);
    expect(v2.risks.some((r) => /p95 latency/.test(r.text))).toBe(true);
    expect(v2.risks.some((r) => r.kind === "blocker")).toBe(true);
  });

  it("clears resolved risks and answered questions", () => {
    expect(v3.risks.some((r) => /p95 latency/.test(r.text))).toBe(false);
    expect(v3.risks.some((r) => r.kind === "blocker")).toBe(false);
    expect(v2.questions.some((q) => /legal review/.test(q.text))).toBe(false);
    expect(v2.questions.some((q) => /on call/.test(q.text))).toBe(false);
  });

  it("leads the summary and follow-up with what changed", () => {
    expect(v2.tldr).toMatch(/^Update: /);
    expect(v2.tldr).toMatch(/Since v1/);
    expect(v2.followUp).toMatch(/What changed since the last brief/);
  });

  it("works across all samples", () => {
    for (const i of [1, 2]) {
      const versions = loop(i);
      expect(versions[1].actions.filter((a) => a.status === "done").length).toBeGreaterThan(0);
      expect(versions[2].actions.length).toBeGreaterThan(versions[0].actions.length);
    }
  });
});

describe("large inputs", () => {
  it("stays fast and bounded on very large input", () => {
    const big = Array.from({ length: 4000 }, (_, i) => `Line ${i}: Priya will review ticket ${i} by Friday. The cache is at risk of overflowing.`).join("\n");
    expect(big.length).toBeGreaterThan(190_000);
    const started = Date.now();
    const brief = buildDemoBrief({ ...base, length: "detailed", source: big });
    expect(Date.now() - started).toBeLessThan(4000);
    expect(brief.actions.length).toBeLessThanOrEqual(30);
    expect(brief.keyPoints.length).toBeLessThanOrEqual(12);
  });

  it("condenses the source for the model and says so", () => {
    const big = "HEAD " + "x".repeat(MODEL_SOURCE_BUDGET * 2) + " TAIL";
    const out = condenseForModel(big);
    expect(out.condensed).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(MODEL_SOURCE_BUDGET + 200);
    expect(out.text.startsWith("HEAD")).toBe(true);
    expect(out.text.endsWith("TAIL")).toBe(true);
    expect(out.text).toMatch(/omitted/i);
    expect(condenseForModel("short text").condensed).toBe(false);
  });

  it("counts words, characters and lines", () => {
    expect(countStats("one two\nthree")).toMatchObject({ words: 3, chars: 13, lines: 2 });
  });
});
