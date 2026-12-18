import type { ActionStatus, Priority, Severity } from "../types";
import { capitalize, stripTrailingPunctuation } from "../text";

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY = "(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?";
const WHEN = [
  "end of (?:the )?(?:day|week|month|sprint|quarter|year)",
  "eod|eow|eom|cob",
  "tomorrow(?: morning| afternoon| noon)?|today|tonight",
  `(?:next |this )?${WEEKDAY}(?: morning| afternoon| noon| eod)?`,
  "next (?:week|sprint|month|quarter)|this (?:week|sprint|month|quarter)",
  `${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)?`,
  `\\d{1,2}(?:st|nd|rd|th)? ${MONTH}`,
  "the \\d{1,2}(?:st|nd|rd|th)",
  "\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?",
  "q[1-4]",
  "\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)(?: (?:utc|gmt|est|edt|pst|pdt|cet|cest|ist|et|pt))?",
  "\\d{1,2}:\\d{2}(?: (?:utc|gmt|est|edt|pst|pdt|cet|cest|ist|et|pt))?",
].join("|");

const DUE_WITH_PREP_RE = new RegExp(`\\s*\\b(?:by|before|due(?: on| by)?|until|no later than|ahead of)\\s+(?:the\\s+)?(${WHEN})\\b`, "i");
const DUE_BARE_RE = new RegExp(`\\s*\\b(?:on\\s+)?(eod|eow|cob|tomorrow(?: morning| afternoon)?|today|tonight|this week|next week|(?:next |this )${WEEKDAY}|${WEEKDAY}(?: morning| afternoon| eod))\\b`, "i");

function prettyDue(raw: string): string {
  const value = raw.trim().replace(/\s+/g, " ");
  if (/^(?:eod|eow|eom|cob)$/i.test(value)) return value.toUpperCase();
  if (/^q[1-4]$/i.test(value)) return value.toUpperCase();
  return capitalize(value)
    .replace(new RegExp(`\\b(${MONTH})\\b`, "gi"), (m) => capitalize(m.toLowerCase()))
    .replace(new RegExp(`\\b(${WEEKDAY})\\b`, "gi"), (m) => capitalize(m.toLowerCase()))
    .replace(/\beod\b/gi, "EOD");
}

/** Pulls a due date out of a task sentence and returns the sentence without it. */
export function extractDue(text: string): { due: string; rest: string } {
  for (const re of [DUE_WITH_PREP_RE, DUE_BARE_RE]) {
    const match = re.exec(text);
    if (match) {
      const rest = `${text.slice(0, match.index)}${text.slice(match.index + match[0].length)}`;
      return { due: prettyDue(match[1]), rest: rest.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").trim() };
    }
  }
  return { due: "", rest: text };
}

const HIGH_RE = /\b(?:urgent(?:ly)?|asap|critical|p0|p1|top priority|high[- ]priority|highest priority|immediately|right away|must[- ]have|before (?:the )?(?:launch|freeze|renewal|call|demo))\b/i;
const LOW_RE = /\b(?:nice[- ]to[- ]have|low[- ]priority|when you (?:get a chance|have time)|eventually|p3|p4|stretch|if time allows|no rush|not urgent)\b/i;
const PRIORITY_PHRASE_RE = /\s*(?:[-–—,(]\s*)?\b(?:(?:this is |it's |it is )?(?:high|low|top|highest|medium)[- ]priority|p[0-4]|asap|urgent|no rush|not urgent|nice[- ]to[- ]have)\b\)?/gi;

export function detectPriority(text: string): Priority {
  if (HIGH_RE.test(text)) return "high";
  if (LOW_RE.test(text)) return "low";
  return "medium";
}

export function stripPriorityPhrase(text: string): string {
  return text.replace(PRIORITY_PHRASE_RE, "").replace(/\s{2,}/g, " ").trim();
}

export const DONE_RE = /\b(?:done|completed?|finished|shipped|merged|fixed|closed|sent|deployed|landed|resolved|signed|delivered|published|live|rolled out|wrapped up|scheduled|booked|confirmed)\b/i;
export const BLOCKED_RE = /\b(?:blocked|stuck|waiting on|waiting for|can't proceed|cannot proceed|on hold)\b/i;
export const IN_PROGRESS_RE = /\b(?:in progress|underway|started|working on|halfway|in review|drafting|ongoing|almost done|wip)\b/i;
export const RESOLVED_RE = /\b(?:resolved|mitigated|no longer|unblocked|cleared|fixed|not a risk|ruled out|back to normal|recovered|green again|closed out|root cause (?:found|identified|confirmed))\b/i;

export function detectStatus(text: string, checked: boolean | null): ActionStatus {
  if (checked === true) return "done";
  if (BLOCKED_RE.test(text)) return "blocked";
  if (IN_PROGRESS_RE.test(text)) return "in_progress";
  return "open";
}

export function detectSeverity(text: string): Severity {
  if (/\b(?:critical|blocker|blocked|severe|outage|churn|sev[- ]?[01]|data loss|legal|deal[- ]breaker|breach|cannot launch|can't launch|no room|revenue|holiday peak|at risk)\b/i.test(text)) return "high";
  if (/\b(?:minor|small|unlikely|low risk|cosmetic|edge case)\b/i.test(text)) return "low";
  return "medium";
}

export function extractMitigation(text: string): { text: string; mitigation: string } {
  const match = /[\s,;—–-]*\b(?:mitigation|workaround|fallback plan|plan b)\s*(?:is|:|—|–|-)\s*(.+)$/i.exec(text);
  if (!match) return { text, mitigation: "" };
  return {
    text: stripTrailingPunctuation(text.slice(0, match.index)),
    mitigation: capitalize(stripTrailingPunctuation(match[1])),
  };
}

export function extractRationale(text: string): { text: string; rationale: string } {
  const match = /[\s,;—–-]+\b(because|so that|given that|due to|in order to)\s+(.+)$/i.exec(text);
  if (!match || match.index < 20) return { text, rationale: "" };
  const lead = match[1].toLowerCase();
  const tail = stripTrailingPunctuation(match[2]);
  const rationale = lead === "because" || lead === "given that" ? capitalize(tail) : capitalize(`${lead} ${tail}`);
  return { text: stripTrailingPunctuation(text.slice(0, match.index)), rationale };
}

export function cleanDecision(text: string): string {
  const stripped = text
    .replace(/^(?:ok(?:ay)?|so|alright|then|final call)[,:]?\s+/i, "")
    .replace(/^(?:we(?:'ve| have)?|the team|everyone|all)\s+(?:decided|agreed)\s+(?:to|that|on)\s+/i, "")
    .replace(/^(?:decided|agreed)\s+(?:to|that|on)\s+/i, "")
    .replace(/^(?:decision|agreed|decided)[^:—–]{0,20}[:—–]\s*/i, "")
    .replace(/^(?:we(?:'ve| have)?|the team)\s+(?:decided|agreed)\s+(?:to|that|on)\s+/i, "");
  return capitalize(stripTrailingPunctuation(stripped));
}

export function cleanTask(text: string): string {
  const stripped = stripPriorityPhrase(text)
    .replace(/^(?:also|then|and|please|pls|go ahead and|just)\s+/i, "")
    .replace(/\s*[-–—]\s*$/, "");
  return capitalize(stripTrailingPunctuation(stripped));
}

export const UNBLOCKED_RE = /\b(?:unblocked|no longer blocked)\b/i;
export const PARTIAL_RE = /\b(?:(?:one|two|three|four|some|most|half|part|\d+) of (?:the )?|partly|partially|almost|nearly)\b/i;

export function cleanRisk(text: string): string {
  const stripped = text
    .replace(/^(?:new (?:issue|concern|risk)\s*:\s*)/i, "")
    .replace(/^(?:I'm|I’m|I am|we're|we are|I'm also|we're also)\s+(?:a bit |a little |really |still )?(?:worried|concerned|nervous)\s+(?:about|that)\s+/i, "");
  return capitalize(stripTrailingPunctuation(stripped));
}

export function cleanQuestion(text: string): string {
  return capitalize(text.replace(/^(?:(?:one|another|an)\s+)?(?:open\s+)?question[^:—–]{0,12}[:—–]\s*/i, "").trim());
}
