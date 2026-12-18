import { describe, expect, it } from "vitest";
import { mergePasses, parsePass, serializePass } from "./protocol";
import { EMPTY_CONTENT, type BriefContent } from "./types";

describe("parsePass", () => {
  it("parses a complete actions pass", () => {
    const { actions } = parsePass("actions", "ACTION: Draft the runbook | Marcus | Thursday | high | open\nACTION: Ship fix | Dana | - | low | done");
    expect(actions).toHaveLength(2);
    expect(actions![0]).toMatchObject({ task: "Draft the runbook", owner: "Marcus", due: "Thursday", priority: "high", status: "open" });
    expect(actions![1]).toMatchObject({ owner: "Dana", due: "", priority: "low", status: "done" });
  });

  it("tolerates bullets, numbering, code fences, think blocks and unknown lines", () => {
    const raw = "<think>planning...</think>\n```\n- DECISION: Keep the date | Priya | Avoids the freeze\n2. QUESTION: Who owns comms? | Alex\nHere is some chatter\n```";
    const out = parsePass("decisions", raw);
    expect(out.decisions).toHaveLength(1);
    expect(out.decisions![0]).toMatchObject({ text: "Keep the date", owner: "Priya", rationale: "Avoids the freeze" });
    expect(out.questions).toHaveLength(1);
    expect(out.questions![0]).toMatchObject({ text: "Who owns comms?", owner: "Alex" });
  });

  it("fills defaults for missing or unknown fields", () => {
    const { actions } = parsePass("actions", "ACTION: Review the contract | | | urgent | wip");
    expect(actions![0]).toMatchObject({ owner: "", due: "", priority: "high", status: "in_progress" });
    const { risks } = parsePass("risks", "RISK: No rollback path\nBLOCKER: Waiting on IT | high | Escalate");
    expect(risks![0]).toMatchObject({ kind: "risk", severity: "medium", mitigation: "" });
    expect(risks![1]).toMatchObject({ kind: "blocker", severity: "high", mitigation: "Escalate" });
  });

  it("returns usable content from a partial stream", () => {
    const partial = "TITLE: Checkout migration\nTLDR: The team aligned on a staged mig";
    const out = parsePass("summary", partial);
    expect(out.title).toBe("Checkout migration");
    expect(out.tldr).toContain("staged mig");
    expect(parsePass("actions", "ACTION: Draft the run").actions![0].task).toBe("Draft the run");
    expect(parsePass("actions", "ACT").actions ?? []).toHaveLength(0);
  });

  it("gives identical items identical ids and distinct items distinct ids", () => {
    const a = parsePass("actions", "ACTION: Ship fix | Dana\nACTION: Ship fix | Dana\nACTION: Write docs | Leo").actions!;
    const b = parsePass("actions", "ACTION: Ship fix | Dana | Friday | high | done").actions!;
    expect(new Set(a.map((x) => x.id)).size).toBe(3);
    expect(b[0].id).toBe(a[0].id);
  });

  it("keeps the follow-up pass as free text", () => {
    expect(parsePass("followup", "Subject: Recap\n\nHi team,\nThanks.").followUp).toBe("Subject: Recap\n\nHi team,\nThanks.");
  });
});

describe("serializePass / mergePasses", () => {
  const content: BriefContent = {
    ...EMPTY_CONTENT,
    title: "Launch sync",
    tldr: "We launch on the 15th.",
    keyPoints: ["Conversion is up 4.2%"],
    decisions: [{ id: "d1", text: "Launch on Dec 15", owner: "Priya", rationale: "" }],
    questions: [{ id: "q1", text: "Who is on call?", owner: "" }],
    actions: [{ id: "a1", task: "Write the runbook", owner: "Marcus", due: "Friday", priority: "high", status: "blocked" }],
    risks: [{ id: "r1", text: "No rollback path", severity: "high", mitigation: "Add a checkpoint", kind: "blocker" }],
    followUp: "Subject: Recap\n\nHi team",
  };

  it("round-trips every pass through the tagged-line protocol", () => {
    const merged = mergePasses(
      {
        summary: parsePass("summary", serializePass("summary", content)),
        decisions: parsePass("decisions", serializePass("decisions", content)),
        actions: parsePass("actions", serializePass("actions", content)),
        risks: parsePass("risks", serializePass("risks", content)),
        followup: parsePass("followup", serializePass("followup", content)),
      },
      "fallback",
    );
    const strip = (c: BriefContent) => JSON.parse(JSON.stringify(c, (k, v) => (k === "id" ? undefined : v)));
    expect(strip(merged)).toEqual(strip(content));
  });

  it("uses the fallback title when the summary pass has none", () => {
    expect(mergePasses({}, "Untitled notes").title).toBe("Untitled notes");
  });
});
