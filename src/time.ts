// Pure time helpers. No date library and no system timezone: everything is computed
// from epoch milliseconds and a fixed "+HH:MM" offset.

const TS_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const OFFSET_RE = /^([+-])(\d{2}):(\d{2})$/;

const pad = (n: number) => String(n).padStart(2, "0");

/** Check by round trip: Date.UTC silently rolls 2026-02-30 over to 2 March. */
function utcFromParts(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number): number | null {
  const t = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  const dt = new Date(t);
  const ok =
    dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d &&
    dt.getUTCHours() === h && dt.getUTCMinutes() === mi && dt.getUTCSeconds() === s;
  return ok ? t : null;
}

/** "+08:00" -> minutes east of UTC. Accepts -12:00 .. +14:00 only (hotel timezones). */
export function parseHotelOffset(tz: string): number | null {
  const m = OFFSET_RE.exec(tz);
  if (!m) return null;
  const mins = Number(m[2]) * 60 + Number(m[3]);
  if (Number(m[3]) > 59) return null;
  const signed = m[1] === "-" ? -mins : mins;
  return signed >= -12 * 60 && signed <= 14 * 60 ? signed : null;
}

/** Offset of a timestamp: "Z" or "+HH:MM" (any real offset up to 23:59). */
function parseTsOffset(s: string): number | null {
  if (s === "Z") return 0;
  const m = OFFSET_RE.exec(s)!;
  if (Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  const mins = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === "-" ? -mins : mins;
}

/** ISO 8601 with a REQUIRED offset -> epoch ms, or null if malformed or not a real date/time. */
export function parseTimestamp(s: string): number | null {
  const m = TS_RE.exec(s);
  if (!m) return null;
  const off = parseTsOffset(m[8]);
  if (off === null) return null;
  const ms = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
  const local = utcFromParts(+m[1], +m[2], +m[3], +m[4], +m[5], m[6] ? +m[6] : 0, ms);
  return local === null ? null : local - off * 60_000;
}

export function isRealDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  return !!m && utcFromParts(+m[1], +m[2], +m[3], 0, 0, 0, 0) !== null;
}

export function toLocal(instantMs: number, tz: string): { date: string; time: string } {
  const off = parseHotelOffset(tz);
  if (off === null) throw new Error(`invalid timezone ${tz}`);
  const d = new Date(instantMs + off * 60_000);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

function addDays(date: string, days: number): string {
  const m = DATE_RE.exec(date)!;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Morning (local date) whose 07:00 ends the shift containing this instant. */
export function shiftMorningOf(instantMs: number, tz: string): string {
  const { date, time } = toLocal(instantMs, tz);
  return time < "07:00" ? date : addDays(date, 1);
}

/**
 * 07:00 on morningDate in the hotel offset, as epoch ms. An event is in scope only if
 * instant < cutoff, so an event at exactly 07:00 counts as the day shift (excluded).
 */
export function cutoffMs(morningDate: string, tz: string): number {
  const m = DATE_RE.exec(morningDate)!;
  const off = parseHotelOffset(tz)!;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], 7, 0, 0, 0) - off * 60_000;
}
