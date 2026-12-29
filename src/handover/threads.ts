import type { Entry, Thread } from "./types.js";

const roomSet = (e: Entry) => new Set([...(e.room ? [e.room] : []), ...e.mentionedRooms]);
const overlaps = (a: Entry, t: Thread) => {
  const mine = roomSet(a);
  return t.entries.some((o) => [...roomSet(o)].some((r) => mine.has(r)));
};
const isOpen = (t: Thread) => t.entries[t.entries.length - 1].status === "open";
const REPLY = /\bre:|update on\b/i;

/**
 * Groups entries (already in time order) into threads. An entry joins a thread when
 *  (a) it is prose whose verified relatesTo points at an entry in that thread,
 *  (b) same family, overlapping rooms, and the thread is still open, or
 *  (c) its text says "Re:" / "Update on" and family and rooms match (may reopen a resolved thread).
 * Limits: two different problems in the same room and family can merge. Compliance (immigration
 * reporting) is one hotel-level backlog, so open compliance threads absorb each other without a room match.
 */
export function buildThreads(entries: Entry[]): Thread[] {
  const threads: Thread[] = [];
  const byRef = new Map<string, Thread>();

  for (const e of entries) {
    let target: Thread | undefined;

    const linked = e.relatesTo.map((r) => byRef.get(r)).filter((t): t is Thread => !!t);
    target = linked.find((t) => t.entries[0].family === e.family) ?? linked[0];

    target ??= [...threads].reverse().find((t) => isOpen(t) && t.entries[0].family === e.family && (e.family === "compliance" || overlaps(e, t)));
    if (!target && REPLY.test(e.sourceText)) target = [...threads].reverse().find((t) => t.entries[0].family === e.family && overlaps(e, t));

    if (!target) {
      target = { entries: [] };
      threads.push(target);
    }
    target.entries.push(e);
    byRef.set(e.ref, target);
  }
  return threads;
}
