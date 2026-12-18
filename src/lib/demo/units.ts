import { sharedTokens } from "../text";

/**
 * Splits messy input (notes, chat logs, transcripts) into classified sentence units.
 * Everything here is rule-based and deterministic: same input, same output.
 */

export type Category = "decision" | "action" | "risk" | "question" | "point";

export interface Unit {
  text: string;
  speaker: string;
  /** Category implied by an explicit label ("Decision: …") or the enclosing section heading. */
  hint: Category | null;
  /** Checkbox state for "- [ ]" / "- [x]" items. */
  checked: boolean | null;
  line: number;
  index: number;
  /** A direct question that the next speaker answers right away. */
  answered: boolean;
}

const LABELS: Array<[RegExp, Category | null]> = [
  [/^(?:decisions?|decided|agreed|agreement|outcomes?|resolution)$/i, "decision"],
  [/^(?:actions?|action items?|todo|to-do|ai|next steps?|tasks?|follow[- ]?ups?|owners?)$/i, "action"],
  [/^(?:risks?|blockers?|concerns?|issues?|new issue|risks? (?:and|&) blockers?|watch ?outs?)$/i, "risk"],
  [/^(?:questions?|q|open questions?|open items?|unknowns?|tbd)$/i, "question"],
  [/^(?:notes?|update|updates|fyi|context|summary|status|discussion|background|agenda|recap|highlights|timeline|impact|overview|notes from the call|customer|call notes|key points)$/i, null],
];

const METADATA_RE = /^(?:attendees|participants|present|date|time|when|where|location|from|to|cc|subject|channel|duration|account|deal size|stage|severity|status page|incident commander|prepared by)\s*:/i;
const TIMESTAMP_RE = /^(?:\[[^\]]{0,16}\d{1,2}:\d{2}[^\]]{0,10}\]|\(?\d{1,2}:\d{2}(?::\d{2})?\s?(?:am|pm)?(?:\s?[A-Z]{2,4})?\)?)\s*[-–—]?\s*/i;
const BULLET_RE = /^(?:[-*•–·]|\d{1,2}[.)])\s+/;
const CHECKBOX_RE = /^\[( |x|X)\]\s+/;
const SPEAKER_RE = /^@?([A-Z][A-Za-z.'-]*(?:\s[A-Z][A-Za-z.'-]*)?)\s*(?:\(([^)]{1,40})\))?\s*:\s+(.+)$/;
const LABEL_PREFIX_RE = /^([A-Za-z][A-Za-z &-]{0,24}?)\s*:\s+(.+)$/;

function labelCategory(name: string): { known: boolean; category: Category | null } {
  for (const [re, category] of LABELS) if (re.test(name.trim())) return { known: true, category };
  return { known: false, category: null };
}

const AFFIRM_RE = /^(?:yes|yep|yeah|yup|no|nope|correct|right|agreed|confirmed|exactly|sure|it is|it does|we do|we are|we can|that's right)\b/i;
const ABBREVIATIONS = /(?:\b(?:e\.g|i\.e|vs|approx|etc|mr|mrs|ms|dr|sr|jr|inc|ltd|no|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.)$/i;

const INTERJECTION_RE = /^(?:yes|no|yep|yeah|yup|nope|great|ok|okay|it is|it does|we do|we are|sure|right|correct|agreed|thanks|thank you|perfect|exactly|got it|sounds good|understood|heads up|makes sense|good point|fair)[.!,]*$/i;
const LEAD_IN_RE = /^(?:yes|yeah|yep|ok|okay|great|sure|right|also|heads up|so|well|and|but|that could work, but|one caveat on the data)[,:]\s+/i;

export function splitSentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+(?=["'“(]?[A-Z0-9@])/);
  const out: string[] = [];
  for (const part of parts) {
    let piece = part.trim();
    if (!piece || INTERJECTION_RE.test(piece)) continue;
    const lead = LEAD_IN_RE.exec(piece);
    if (lead && piece.length - lead[0].length > 12) {
      piece = piece.slice(lead[0].length);
      piece = piece.charAt(0).toUpperCase() + piece.slice(1);
    }
    const prev = out[out.length - 1];
    if (prev !== undefined && (ABBREVIATIONS.test(prev) || piece.length < 12 || prev.length < 12)) {
      out[out.length - 1] = `${prev} ${piece}`;
    } else {
      out.push(piece);
    }
  }
  return out;
}

function headingName(line: string): string | null {
  const md = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
  if (md) return md[1];
  const bold = /^\*\*(.+?)\*\*:?$/.exec(line);
  if (bold) return bold[1];
  // A short standalone line such as "Decisions" or "Action items:".
  const plain = /^([A-Z][A-Za-z /&-]{2,38}):?$/.exec(line);
  if (plain && plain[1].split(/\s+/).length <= 5 && labelCategory(plain[1]).known) return plain[1];
  return null;
}

export function parseUnits(source: string): Unit[] {
  const units: Unit[] = [];
  const lineInfos: Array<{ speaker: string; lead: string; first: number; count: number }> = [];
  let section: Category | null = null;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const firstContentLine = lines.findIndex((l) => l.trim().length > 0);

  lines.forEach((rawLine, lineIndex) => {
    let line = rawLine.trim();
    if (!line || /^[-=_*~]{3,}$/.test(line)) return;

    const heading = headingName(line);
    if (heading !== null) {
      section = labelCategory(heading.replace(/[:\s]+$/, "")).category;
      return;
    }

    line = line.replace(TIMESTAMP_RE, "");
    const hadBullet = BULLET_RE.test(line);
    line = line.replace(BULLET_RE, "");
    let checked: boolean | null = null;
    const checkbox = CHECKBOX_RE.exec(line);
    if (checkbox) {
      checked = checkbox[1].toLowerCase() === "x";
      line = line.slice(checkbox[0].length);
    }
    line = line.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").trim();
    if (!line || METADATA_RE.test(line)) return;

    let speaker = "";
    let hint: Category | null = null;

    // Up to two prefixes: "Priya: Decision: we keep the date".
    for (let i = 0; i < 2; i++) {
      const label = LABEL_PREFIX_RE.exec(line);
      if (label) {
        const info = labelCategory(label[1]);
        if (info.known) {
          hint = info.category ?? hint;
          line = label[2].trim();
          continue;
        }
      }
      if (!speaker) {
        const who = SPEAKER_RE.exec(line);
        if (who && who[3].length > 1) {
          speaker = who[1];
          line = who[3].trim();
          continue;
        }
      }
      break;
    }

    // A title-like first line ("Thursday update from #checkout") is not content.
    if (lineIndex === firstContentLine && !speaker && !hint && !hadBullet && line.length < 90 && !/[.!?]$/.test(line)) {
      return;
    }
    const effectiveHint = hint ?? section;

    const info = { speaker, lead: line, first: units.length, count: 0 };
    lineInfos.push(info);
    for (const sentence of splitSentences(line)) {
      info.count++;
      units.push({
        text: sentence,
        speaker,
        hint: effectiveHint,
        checked,
        line: lineIndex,
        index: units.length,
        answered: false,
      });
    }
  });

  // In a conversation, a question that a different speaker responds to on the next line is
  // treated as answered. Explicitly labelled open questions are never dropped this way.
  lineInfos.forEach((info, k) => {
    const next = lineInfos[k + 1];
    if (!next || !info.speaker || !next.speaker || next.speaker === info.speaker) return;
    if (next.lead.trim().endsWith("?")) return;
    const affirm = AFFIRM_RE.test(next.lead);
    for (let i = info.first; i < info.first + info.count; i++) {
      const unit = units[i];
      if (unit.hint || !unit.text.trim().endsWith("?")) continue;
      if (affirm || sharedTokens(unit.text, next.lead) >= 1) unit.answered = true;
    }
  });
  return units;
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

const NOT_A_PERSON = new Set(
  "We I It This That They There The He She You If Agreed Decided Need Want Plan Going Goal Able Due Back Up According Thanks Next Not How What When Who Why Time Reason Way Ready Also And But So Then Our My Their Still Just Please Maybe Yes No Okay Ok Note Update Today Tomorrow Everyone Someone Anyone Nobody Hard Easy Happy Glad Good Great Trying Hoping Looking Close Closer Up Down Plus Launch Beta Decision Action Risk Question Conversion Revenue Traffic Latency Nothing Something Everything Each All Both Some Most Any One Two Three Here Once Since Until While Before After Unless Whether Either Neither".split(" "),
);

const COMMIT_RE = /^@?([A-Z][A-Za-z'-]+(?:\s[A-Z][A-Za-z'-]+)?)(?:\s*(?:and|&|\+)\s*([A-Z][A-Za-z'-]+))?\s+(will own|will|to|is going to|are going to|needs to|need to|has to|must|owns|is taking|agreed to|volunteered to|committed to|is on point to)\s+(?!not\b|be able\b)(.+)$/;
const SELF_RE = /\b(?:I'll|I’ll|I will|I am going to|I'm going to|I’m going to|I can take|I'll take|let me|I need to|I can have|I own)\s+(?!not\b)(.+)$/i;
const REQUEST_RE = /^(?:@?([A-Z][A-Za-z'-]+)[,:]?\s+)?(?:can|could|would|will) you\s+(?:please\s+)?(.+?)\??$/;
const PLEASE_RE = /^@?([A-Z][A-Za-z'-]+)[,:]?\s+(?:please|pls)\s+(.+)$/;
const MENTION_RE = /^@([A-Z][A-Za-z'-]+)\s+(?:please\s+)?([a-z].+)$/;
const LOOSE_ACTION_RE = /^(?:we|someone|somebody|the team)\s+(?:need to|needs to|have to|has to|must|should)\s+(.+)$/i;

const DECISION_RE = /\b(?:decided|decision|agreed|(?:was|were|is|are|been|got|has|have) approved|approved (?:the|a|an|to)\b|signed off|sign-off|settled on|final call|consensus|green[- ]?light(?:ed)?|ruled out|we(?:'ll| will) go with|going with|go with|we(?:'re| are) (?:not )?(?:going to|shipping|moving|keeping|dropping|cutting|launching|holding|sticking)|we will not|we won't|will not ship|out of scope|deferred to|postponed? to|pushed to|moves? to|locked in|let's (?:go|do|ship|keep|cut|drop|move|stick|hold|launch|plan))\b/i;
const QUESTION_RE = /\?\s*$|\b(?:open question|tbd|to be decided|still need to (?:decide|figure|confirm)|unclear (?:if|whether|how|who|what)|not sure (?:if|whether|how|who|what)|don't know (?:if|whether|how|who|what)|need clarity)\b/i;
const RISK_RE = /\b(?:risks?|risky|blockers?|blocked|concern(?:ed|s)?|worr(?:y|ied)|at risk|slip(?:s|ping|ped)?|delay(?:s|ed)?|bottleneck|outage|regression|churn|escalat\w+|not confident|single point of failure|above (?:our|the) \S+ ?budget|over budget|no root cause|don't have a root cause|haven't|hasn't|has not|have not|not been|without a|could (?:break|fail|lose|miss)|might (?:break|fail|lose|miss)|may (?:break|fail|lose|miss)|threat\w*|deal[- ]breaker|pushback|objection|vulnerab\w+|degrad\w+|backlog is growing|data loss|sla breach|breach)\b/i;
const CLEARED_RE = /\b(?:resolved|mitigated|no longer|unblocked|cleared|not a risk|ruled out|back to normal|recovered)\b/i;
const SMALL_TALK_RE = /^(?:thanks|thank you|thx|hi|hello|hey|ok|okay|sounds good|great|cool|nice|\+1|lol|bye|good (?:morning|afternoon)|got it|will do|perfect|awesome)\b/i;

export interface OwnedTask {
  owner: string;
  task: string;
}

function ownerOk(name: string): boolean {
  return !NOT_A_PERSON.has(name.split(/\s+/)[0]);
}

/** Recognises a commitment and returns its owner and task, or null. */
export function matchCommitment(unit: Unit): OwnedTask | null {
  const text = unit.text.trim();

  const commit = COMMIT_RE.exec(text);
  if (commit && ownerOk(commit[1]) && (commit[3] !== "to" || /^[a-z]/.test(commit[4]))) {
    const owner = commit[2] && ownerOk(commit[2]) ? `${commit[1]} & ${commit[2]}` : commit[1];
    return { owner, task: commit[4] };
  }

  const request = REQUEST_RE.exec(text);
  if (request && (request[1] ? ownerOk(request[1]) : true) && text.endsWith("?")) {
    if (request[1]) return { owner: request[1], task: request[2] };
  }

  const please = PLEASE_RE.exec(text);
  if (please && ownerOk(please[1])) return { owner: please[1], task: please[2] };

  const mention = MENTION_RE.exec(text);
  if (mention) return { owner: mention[1], task: mention[2] };

  if (unit.speaker) {
    const self = SELF_RE.exec(text);
    if (self && !text.endsWith("?")) return { owner: unit.speaker, task: self[1] };
  }
  return null;
}

export function matchLooseAction(unit: Unit): OwnedTask | null {
  const loose = LOOSE_ACTION_RE.exec(unit.text.trim());
  return loose ? { owner: "", task: loose[1] } : null;
}

export function isSmallTalk(unit: Unit): boolean {
  const words = unit.text.trim().split(/\s+/).length;
  return words < 4 || (words < 8 && SMALL_TALK_RE.test(unit.text.trim()));
}

export function classify(unit: Unit): Category | null {
  if (unit.hint) return unit.hint;
  if (isSmallTalk(unit)) return null;
  if (unit.checked !== null) return "action";
  if (matchCommitment(unit)) return "action";
  if (unit.text.trim().endsWith("?")) return unit.answered ? null : "question";
  if (DECISION_RE.test(unit.text)) return "decision";
  if (QUESTION_RE.test(unit.text)) return unit.answered ? null : "question";
  if (RISK_RE.test(unit.text) && !CLEARED_RE.test(unit.text)) return "risk";
  if (matchLooseAction(unit)) return "action";
  return "point";
}

