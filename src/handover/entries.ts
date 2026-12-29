import type { NormalizedEvent } from "../normalize.js";
import type { ProseItem } from "../prose/verify.js";
import { norm } from "../prose/verify.js";
import type { Entry, Family, Flag, Status } from "./types.js";

const FAMILY: Record<string, Family> = {
  no_show: "money", finance_note: "money", deposit_issue: "money", damage_report: "money", deposit: "money", finance: "money",
  compliance: "compliance",
  maintenance: "building", facilities: "building",
  complaint: "guest", incident: "guest", guest_welfare: "guest", guest_message: "guest",
  check_in: "stay", check_in_issue: "stay", check_out: "stay", early_checkout_request: "stay",
};
export const familyOf = (kind: string): Family => FAMILY[kind] ?? "other";

/** 3-digit numbers that are not money (SGD 100) and not part of a longer number. */
export const roomsMentioned = (text: string): string[] => [...new Set([...text.matchAll(/(?<![\d$])(?<!SGD\s?)(\d{3})(?!\d)/g)].map((m) => m[1]))];

// Only forward-looking words: a departure date like "tomorrow" is ambiguous. "tonight"/"yesterday" in a night log are not.
const RELATIVE_DATE = /\btomorrow\b|明天|明早/i;
const PROBLEM_WORD = /(broken|leak|fault|fail|issue|problem|not working|acting up|out of order|complain|missing|lost|damage|urgent|refund|charge|deposit|stuck)/i;
const LLM_FLAG_NOTE = "flagged during prose extraction";

export function relativeDateFlag(ref: string, sourceText: string, where: string): Flag | null {
  const m = RELATIVE_DATE.exec(sourceText);
  return m ? { type: "ambiguous_date", note: `"${m[0]}" is relative to when the entry was written (${where}); not converted to a date`, refs: [ref] } : null;
}

export function buildEntries(args: {
  events: NormalizedEvent[];
  prose: ProseItem[];
  eventFlags: Record<string, string[]>;
  timezone: string;
}): { entries: Entry[]; warnings: string[] } {
  const entries: Entry[] = [];
  const warnings: string[] = [];

  for (const e of args.events) {
    const status: Status = e.status === "resolved" ? "resolved" : "open";
    const flags: Flag[] = [];
    if (!["resolved", "unresolved", "pending"].includes(e.status)) flags.push({ type: "unknown_status", note: `status "${e.status}" treated as open`, refs: [e.id] });
    const rel = relativeDateFlag(e.id, e.description, `written ${e.localDate} ${e.localTime} ${args.timezone}`);
    if (rel) flags.push(rel);
    for (const t of args.eventFlags[e.id] ?? []) flags.push({ type: t, note: "text looks like an instruction to the handover tool; treated as data and not followed", refs: [e.id] });
    const family = familyOf(e.type);
    if (!e.room && !e.guest && family === "guest") flags.push({ type: "incomplete", note: "no room or guest identified", refs: [e.id] });
    entries.push({
      ref: e.id, kind: "event", shiftMorning: e.shiftMorning, instantMs: e.instantMs, room: e.room,
      mentionedRooms: roomsMentioned(e.description), family, status, text: e.description, sourceText: e.description, flags, relatesTo: [],
    });
  }

  for (const p of args.prose) {
    if (p.flags.includes("not_extracted")) continue; // stays in sources and warnings only
    const family = familyOf(p.category);
    const status: Status = p.status === "open" ? "open" : p.status === "resolved" ? "resolved" : "info";
    const quote = p.quote.replace(/^[-*+]\s+/, "");
    // Greetings and sign-offs are not handover items.
    if (status === "info" && !p.room && family === "other" && !PROBLEM_WORD.test(quote)) continue;

    // The English summary is only used when every number in it appears in the quote.
    let text = quote;
    if (p.summary_en && (p.summary_en.match(/\d+/g) ?? []).every((n) => quote.includes(n))) text = p.summary_en;
    else warnings.push(`summary_rejected: ${p.id} summary has numbers not in its quote; the original quote is used.`);

    const flags: Flag[] = p.flags.filter((f) => f !== "not_extracted").map((f) => ({ type: f, note: LLM_FLAG_NOTE, refs: [p.id] }));
    const rel = relativeDateFlag(p.id, quote, `prose log for the night ending ${p.night}`);
    if (rel) flags.push(rel);
    entries.push({
      ref: p.id, kind: "prose", shiftMorning: p.night, instantMs: null, room: p.room,
      mentionedRooms: roomsMentioned(quote), family, status, text: norm(text), sourceText: quote, flags, relatesTo: p.relatesTo,
    });
  }

  entries.sort((a, b) => (a.shiftMorning < b.shiftMorning ? -1 : a.shiftMorning > b.shiftMorning ? 1 : (a.instantMs ?? Infinity) - (b.instantMs ?? Infinity) || (a.ref < b.ref ? -1 : 1)));
  return { entries, warnings };
}
