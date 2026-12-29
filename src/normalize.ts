import type { HandoverRequest, InputEvent } from "./schema.js";
import { cutoffMs, parseTimestamp, shiftMorningOf, toLocal } from "./time.js";

export type NormalizedEvent = InputEvent & {
  instantMs: number;
  localDate: string;
  localTime: string;
  shiftMorning: string;
  tonight: boolean;
};

export type NormalizeResult = {
  included: NormalizedEvent[];
  excluded: { id: string; reason: string }[];
  warnings: string[];
};

const KNOWN_STATUS = new Set(["resolved", "unresolved", "pending"]);

export function normalizeEvents(req: HandoverRequest): NormalizeResult {
  const tz = req.hotel.timezone;
  const cutoff = cutoffMs(req.morningDate, tz);
  const warnings: string[] = [];
  const included: NormalizedEvent[] = [];
  const excluded: { id: string; reason: string }[] = [];

  for (const e of req.events) {
    const instantMs = parseTimestamp(e.timestamp)!; // validated by the schema
    if (!KNOWN_STATUS.has(e.status)) warnings.push(`Unknown status "${e.status}" on ${e.id}; kept as given.`);
    if (instantMs >= cutoff) {
      excluded.push({ id: e.id, reason: "after_cutoff" });
      continue;
    }
    const local = toLocal(instantMs, tz);
    // Night shift is roughly 23:00-07:00; 07:00 <= local time < 22:00 is unusual.
    if (local.time >= "07:00" && local.time < "22:00") {
      warnings.push(`Event outside usual night-shift hours: ${e.id} at ${local.date} ${local.time}.`);
    }
    const shiftMorning = shiftMorningOf(instantMs, tz);
    included.push({
      ...e,
      instantMs,
      localDate: local.date,
      localTime: local.time,
      shiftMorning,
      tonight: shiftMorning === req.morningDate,
    });
  }

  included.sort((a, b) => a.instantMs - b.instantMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  if (req.events.length === 0 && req.proseText.trim() === "") {
    warnings.push("No input received; verify the feed.");
  } else if (req.events.length > 0 && !included.some((e) => e.tonight)) {
    warnings.push(`No events logged for the shift ending ${req.morningDate} 07:00; verify the feed.`);
  }
  return { included, excluded, warnings };
}
