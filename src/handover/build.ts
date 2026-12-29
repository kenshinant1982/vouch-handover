import type { NormalizedEvent } from "../normalize.js";
import type { ProseItem, Source } from "../prose/verify.js";
import { buildEntries } from "./entries.js";
import { prioritize } from "./priority.js";
import { analyzeThread } from "./state.js";
import { itemText } from "./text.js";
import { buildThreads } from "./threads.js";
import type { HandoverItem, Priority, State } from "./types.js";

const P: Record<Priority, number> = { act: 0, pending: 1, fyi: 2 };
const S: Record<State, number> = { still_open: 0, new_tonight: 1, newly_resolved: 2, resolved_earlier: 3 };

export type BuildResult = {
  items: HandoverItem[];
  sources: Record<string, Source>;
  warnings: string[];
  decisions: { itemId: string; state: State; priority: Priority; rule: string; refs: string[] }[];
};

export function buildHandover(args: {
  morningDate: string;
  timezone: string;
  events: NormalizedEvent[];
  prose: ProseItem[];
  eventFlags: Record<string, string[]>;
  sources: Record<string, Source>;
}): BuildResult {
  const { entries, warnings } = buildEntries({ events: args.events, prose: args.prose, eventFlags: args.eventFlags, timezone: args.timezone });
  const drafts = [];
  for (const t of buildThreads(entries)) {
    const a = analyzeThread(t, args.morningDate);
    if (!a.state) continue;
    const { priority, rule } = prioritize({ entries: t.entries, flags: a.flags, state: a.state });
    // Room of the latest entry only: an older entry's room would mislabel threads that cover several rooms (passports).
    const room = t.entries[t.entries.length - 1].room;
    drafts.push({
      key: t.entries[0].shiftMorning, priority, state: a.state, rule,
      item: { text: itemText({ entries: t.entries, state: a.state, room }), priority, state: a.state, refs: t.entries.map((e) => e.ref), room, flags: a.flags },
    });
  }
  drafts.sort((x, y) => P[x.priority] - P[y.priority] || S[x.state] - S[y.state] || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));

  const items: HandoverItem[] = drafts.map((d, i) => ({ id: `item_${i + 1}`, ...d.item }));
  // Referenced sources, plus every verified prose line so nothing from the log is hidden.
  const sources: Record<string, Source> = {};
  for (const [id, s] of Object.entries(args.sources)) if (s.kind === "prose") sources[id] = s;
  for (const it of items) for (const r of it.refs) sources[r] = args.sources[r];
  return {
    items, sources, warnings,
    decisions: drafts.map((d, i) => ({ itemId: items[i].id, state: d.state, priority: d.priority, rule: d.rule, refs: items[i].refs })),
  };
}
