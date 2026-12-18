export type Priority = "high" | "medium" | "low";
export type ActionStatus = "open" | "in_progress" | "blocked" | "done";
export type Severity = "high" | "medium" | "low";

export interface ActionItem {
  id: string;
  task: string;
  owner: string;
  due: string;
  priority: Priority;
  status: ActionStatus;
}

export interface Decision {
  id: string;
  text: string;
  owner: string;
  rationale: string;
}

export interface Risk {
  id: string;
  text: string;
  severity: Severity;
  mitigation: string;
  kind: "risk" | "blocker";
}

export interface Question {
  id: string;
  text: string;
  owner: string;
}

export interface BriefContent {
  title: string;
  tldr: string;
  keyPoints: string[];
  decisions: Decision[];
  questions: Question[];
  actions: ActionItem[];
  risks: Risk[];
  followUp: string;
}

export const PASS_IDS = ["summary", "decisions", "actions", "risks", "followup"] as const;
export type PassId = (typeof PASS_IDS)[number];

export type Engine = "fireworks" | "demo";
export type BriefLength = "short" | "standard" | "detailed";
export type Tone = "crisp" | "executive" | "friendly";

export interface Settings {
  /** "auto" uses Fireworks when the server has a key, otherwise the local demo engine. */
  engine: "auto" | "demo";
  model: string;
  temperature: number;
  length: BriefLength;
  tone: Tone;
}

export type PassStatus = "queued" | "streaming" | "done" | "error";

export interface PassMetric {
  pass: PassId;
  engine: Engine;
  status: PassStatus;
  /** Model id, only for real Fireworks calls. */
  model?: string;
  /** Time to first token measured by our server around the Fireworks call (ms). */
  ttftMs?: number;
  /** Total Fireworks call time measured by our server (ms). */
  totalMs?: number;
  /** Time to first byte seen by the browser, including our proxy hop (ms). */
  clientTtftMs?: number;
  /** End-to-end time seen by the browser (ms). */
  clientTotalMs?: number;
  /** Token usage as reported by Fireworks. Never estimated. */
  promptTokens?: number;
  completionTokens?: number;
  /** completionTokens / generation time, only when Fireworks reported usage. */
  tokensPerSec?: number;
  /** Server-side timings reported by Fireworks itself (perf_metrics), when present. */
  fwTtftMs?: number;
  fwProcessingMs?: number;
  /** Local compute time of the demo engine (ms). Not a benchmark. */
  localComputeMs?: number;
  /** Characters produced so far (used for progress display). */
  chars: number;
  /** Set when a live pass failed and the local demo engine took over. */
  fallbackReason?: string;
  error?: string;
}

export interface RunMetrics {
  /** Engine requested for the run. Individual passes may have fallen back. */
  engine: Engine;
  model?: string;
  startedAt: number;
  /** Wall-clock time for all parallel passes (ms). */
  wallMs: number;
  passes: PassMetric[];
}

export interface BriefVersion {
  id: string;
  number: number;
  createdAt: number;
  content: BriefContent;
  /** The follow-up update that produced this version (empty for v1). */
  update: string;
  metrics: RunMetrics;
  settings: Pick<Settings, "length" | "tone" | "temperature">;
}

export interface Brief {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  source: string;
  /** Sample id when the brief was started from a built-in sample. */
  sampleId?: string;
  versions: BriefVersion[];
}

export interface GenerationInput {
  source: string;
  /** Follow-up update text (the Loop). */
  update?: string;
  /** Content of the version being updated. */
  previous?: BriefContent;
  versionNumber: number;
  length: BriefLength;
  tone: Tone;
}

export const EMPTY_CONTENT: BriefContent = {
  title: "",
  tldr: "",
  keyPoints: [],
  decisions: [],
  questions: [],
  actions: [],
  risks: [],
  followUp: "",
};
