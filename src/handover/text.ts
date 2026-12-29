import type { Entry, State } from "./types.js";

/** Item text from a template; no model. Facts come only from the last entry of the thread. */
export function itemText(args: { entries: Entry[]; state: State; room: string | null }): string {
  const { entries, state, room } = args;
  const last = entries[entries.length - 1];
  const label = room ? `Room ${room}` : entries[0].family === "building" ? "Area" : "General";
  const untrusted = last.flags.some((f) => f.type === "untrusted_instruction");
  // The note's own words are not repeated: it asks the tool to approve things, which must never read as fact.
  const body = untrusted
    ? `Guest note filed for the morning team to review. It contains instructions addressed to the handover tool; they were treated as data and not followed (${last.ref}).`
    : last.text.trim();
  const since = state === "still_open" ? ` (open since ${entries[0].shiftMorning})` : "";
  return `${label} — ${body}${since}`;
}
