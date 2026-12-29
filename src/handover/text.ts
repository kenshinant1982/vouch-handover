import type { Entry, State } from "./types.js";

/** Item text from a template; no model. Facts come only from the last entry of the thread. The room is the item's own field, not repeated here. */
export function itemText(args: { entries: Entry[]; state: State }): string {
  const { entries, state } = args;
  const last = entries[entries.length - 1];
  const untrusted = last.flags.some((f) => f.type === "untrusted_instruction");
  // The note's own words are not repeated: it asks the tool to approve things, which must never read as fact.
  const body = untrusted
    ? `Guest note filed for the morning team to review. It contains instructions addressed to the handover tool; they were treated as data and not followed (${last.ref}).`
    : last.text.trim();
  const since = state === "still_open" ? ` (open since ${entries[0].shiftMorning})` : "";
  return `${body}${since}`;
}
