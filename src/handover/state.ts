import type { Entry, Flag, State, Thread } from "./types.js";

export type Analysis = { state: State | null; flags: Flag[]; everOpen: boolean };

/**
 * State is computed from the thread only (never from the LLM). Returns state=null for threads
 * that are not worth reporting: earlier threads that were never open and carry no warning flag.
 */
export function analyzeThread(t: Thread, morningDate: string): Analysis {
  const first = t.entries[0];
  const last = t.entries[t.entries.length - 1];
  const flags: Flag[] = t.entries.flatMap((e) => e.flags);

  // An open entry after a resolved one: someone reopened it, or the sources disagree.
  let lastResolved: Entry | null = null;
  for (const e of t.entries) {
    if (e.status === "open" && lastResolved) {
      const refs = [lastResolved.ref, e.ref];
      flags.push({ type: "reopened", note: `${e.ref} is open after ${lastResolved.ref} reported it resolved`, refs });
      flags.push({ type: "contradiction", note: `${lastResolved.ref} says resolved but ${e.ref} says open`, refs });
    }
    if (e.status === "resolved") lastResolved = e;
    else if (e.status === "open") lastResolved = null;
  }

  const unique = new Map(flags.map((f) => [`${f.type}|${f.note}`, f]));
  const everOpen = t.entries.some((e) => e.status === "open");
  let state: State;
  if (first.shiftMorning === morningDate) state = "new_tonight";
  else if (last.status === "open") {
    state = "still_open";
    if (last.shiftMorning !== morningDate) {
      const f: Flag = { type: "no_update_since", note: `no entry since the shift ending ${last.shiftMorning}`, refs: [last.ref] };
      unique.set(`${f.type}|${f.note}`, f);
    }
  } else state = last.shiftMorning === morningDate ? "newly_resolved" : "resolved_earlier";

  const all = [...unique.values()];
  const warn = all.some((f) => ["assumption", "incomplete", "unknown_room", "contradiction", "ambiguous_date", "untrusted_instruction", "unknown_status"].includes(f.type));
  const skip = state === "resolved_earlier" && !everOpen && !warn;
  return { state: skip ? null : state, flags: all, everOpen };
}
