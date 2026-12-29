import { isRealDate } from "../time.js";

export type ProseBlock = {
  /** Morning (YYYY-MM-DD) the night ends on, or null when the heading has no recognizable date. */
  morning: string | null;
  header: string;
  text: string;
  /** Offset of `text` inside the original proseText. */
  offsetStart: number;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const ISO_RE = /(\d{4})-(\d{2})-(\d{2})/g;
const DAY_MONTH_RE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}\\b`, "gi");
const MONTH_DAY_RE = new RegExp(`\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "gi");

const pad = (n: number) => String(n).padStart(2, "0");

/** Last date written in `s` (ISO, "28 May" or "May 28"), as {y?, m, d}; year only when ISO. */
function lastDate(s: string): { y?: number; m: number; d: number } | null {
  const found: { idx: number; y?: number; m: number; d: number }[] = [];
  for (const m of s.matchAll(ISO_RE)) found.push({ idx: m.index!, y: +m[1], m: +m[2], d: +m[3] });
  for (const m of s.matchAll(DAY_MONTH_RE)) found.push({ idx: m.index!, m: MONTHS.indexOf(m[2].toLowerCase()) + 1, d: +m[1] });
  for (const m of s.matchAll(MONTH_DAY_RE)) found.push({ idx: m.index!, m: MONTHS.indexOf(m[1].toLowerCase()) + 1, d: +m[2] });
  found.sort((a, b) => a.idx - b.idx);
  return found.length ? found[found.length - 1] : null;
}

/** Morning date of a night heading. The year comes from morningDate; a later month means the previous year. */
export function parseHeaderMorning(header: string, morningDate: string): string | null {
  const afterMorning = header.search(/morning/i);
  const d = (afterMorning >= 0 ? lastDate(header.slice(afterMorning)) : null) ?? lastDate(header);
  if (!d) return null;
  const refYear = +morningDate.slice(0, 4);
  const refMonth = +morningDate.slice(5, 7);
  const year = d.y ?? (d.m > refMonth ? refYear - 1 : refYear);
  const iso = `${year}-${pad(d.m)}-${pad(d.d)}`;
  return isRealDate(iso) ? iso : null;
}

const isHeader = (line: string) => /^\s*#{1,6}\s.*(night of|morning)/i.test(line) || /^\s*(\*\*)?night of\b/i.test(line);
const isDecoration = (line: string) => /^\s*(#|>|-{3,}\s*$|\*{3,}\s*$)/.test(line);

export function splitProse(proseText: string, morningDate: string): ProseBlock[] {
  if (proseText.trim() === "") return [];
  const lines = proseText.split(/(?<=\n)/); // keep line endings so offsets stay exact
  const blocks: ProseBlock[] = [];
  let cur: { header: string; start: number; text: string } | null = null;
  let pre = { start: 0, text: "" };
  let offset = 0;
  for (const line of lines) {
    if (isHeader(line)) {
      if (cur) blocks.push(finish(cur));
      cur = { header: line.trim(), start: offset + line.length, text: "" };
    } else if (cur) cur.text += line;
    else pre.text += line;
    offset += line.length;
  }
  if (cur) blocks.push(finish(cur));

  const preHasContent = pre.text.split(/\r?\n/).some((l) => l.trim() !== "" && !isDecoration(l));
  const out: ProseBlock[] = [];
  if (preHasContent) out.push({ morning: null, header: "", text: pre.text, offsetStart: pre.start });
  return out.concat(blocks);

  function finish(c: { header: string; start: number; text: string }): ProseBlock {
    return { morning: parseHeaderMorning(c.header, morningDate), header: c.header, text: c.text, offsetStart: c.start };
  }
}
