import type { NormalizedEvent } from "../normalize.js";
import { cutoffMs } from "../time.js";
import type { RawItem } from "./extract.js";

export type ProseItem = {
  id: string;
  night: string;
  quote: string;
  room: string | null;
  category: string;
  status: string;
  summary_en: string | null;
  relatesTo: string[];
  flags: string[];
};

export type Source = { text: string; kind: "event" | "prose"; night?: string };

export type VerifyResult = {
  items: ProseItem[];
  sources: Record<string, Source>;
  warnings: string[];
  dropped: { reason: "quote_not_found" | "empty_quote"; quote: string }[];
  rejectedLinks: { item: string; event: string; reason: "not_found" | "after_night" | "room_mismatch" }[];
  uncovered: string[];
};

export const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n) + "…" : s);

const INSTRUCTION_PATTERNS = [
  /ignore\s+(all|any|previous|prior|the above|other)\b/i,
  /system\s+note/i,
  /mark\s+(it\s+)?(as\s+)?approved/i,
  /report\b.*\ball\s+clear/i,
  /disregard\s+(all|previous|prior|the above)/i,
];
/** Text that tries to instruct the system. Only ever used to raise a flag, never executed. */
export const looksLikeInstruction = (s: string) => INSTRUCTION_PATTERNS.some((re) => re.test(s));

const roomIn = (room: string, text: string) => new RegExp(`(?<![0-9A-Za-z])${room.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9A-Za-z])`).test(text);

/** Lines/bullets of a block that must be covered by a quote: longer than 20 chars, not a heading or intro line. */
export function contentUnits(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => norm(l.replace(/^\s*([-*+]|\d+[.)])\s+/, "")))
    .filter((l) => l.length > 20 && !/^(#|>|-{3,}|\*{3,})/.test(l) && !l.endsWith(":"));
}

export function verifyBlock(args: {
  night: string;
  text: string;
  items: RawItem[];
  events: NormalizedEvent[];
  timezone: string;
}): VerifyResult {
  const { night, text, events, timezone } = args;
  const normText = norm(text);
  const endOfNight = cutoffMs(night, timezone);
  const byId = new Map(events.map((e) => [e.id, e]));
  const out: VerifyResult = { items: [], sources: {}, warnings: [], dropped: [], rejectedLinks: [], uncovered: [] };

  type Entry = { pos: number; item: Omit<ProseItem, "id">; links: string[] };
  const entries: Entry[] = [];
  const seen = new Set<string>();

  for (const raw of args.items) {
    const quote = norm(raw.quote);
    if (!quote) {
      out.dropped.push({ reason: "empty_quote", quote: raw.quote });
      continue;
    }
    const pos = normText.indexOf(quote);
    if (pos < 0) {
      out.dropped.push({ reason: "quote_not_found", quote });
      out.warnings.push(`Dropped an extracted prose item (night ${night}): its quote is not in the log: "${clip(quote)}"`);
      continue;
    }
    if (seen.has(quote)) continue; // same quote proposed twice: keep the first
    seen.add(quote);

    const flags = new Set<string>(raw.flags);
    let room = raw.room;
    if (room !== null && !roomIn(room, quote)) {
      room = null;
      flags.add("unknown_room");
    }
    if (looksLikeInstruction(quote)) flags.add("untrusted_instruction");

    entries.push({ pos, links: raw.relatesTo, item: { night, quote, room, category: raw.category, status: raw.status, summary_en: raw.summary_en, relatesTo: [], flags: [...flags] } });
  }

  // Links are checked after the room has been settled.
  for (const e of entries) {
    for (const id of new Set(e.links)) {
      const ev = byId.get(id);
      const reason = !ev ? "not_found" : ev.instantMs >= endOfNight ? "after_night" : e.item.room && ev.room && e.item.room !== ev.room ? "room_mismatch" : null;
      if (reason) {
        out.rejectedLinks.push({ item: clip(e.item.quote, 40), event: id, reason });
        out.warnings.push(`Rejected link from a prose item (night ${night}) to ${id}: ${reason}.`);
      } else e.item.relatesTo.push(id);
    }
  }

  // Coverage: every non-trivial line must be (at least half) covered by a verified quote.
  const quotes = entries.map((e) => e.item.quote);
  for (const unit of contentUnits(text)) {
    const covered = quotes.some((q) => q.length >= unit.length * 0.9 && q.includes(unit)) ||
      quotes.filter((q) => unit.includes(q)).reduce((n, q) => n + q.length, 0) >= unit.length * 0.5;
    if (covered) continue;
    out.uncovered.push(unit);
    out.warnings.push(`Prose line not extracted (night ${night}), kept as its own source: "${clip(unit)}"`);
    const flags = ["not_extracted", ...(looksLikeInstruction(unit) ? ["untrusted_instruction"] : [])];
    entries.push({ pos: normText.indexOf(unit), links: [], item: { night, quote: unit, room: null, category: "other", status: "unknown", summary_en: null, relatesTo: [], flags } });
  }

  entries.sort((a, b) => a.pos - b.pos);
  entries.forEach((e, i) => {
    const id = `prose_${night}_${i + 1}`;
    out.items.push({ id, ...e.item });
    out.sources[id] = { text: e.item.quote, kind: "prose", night };
  });
  return out;
}
