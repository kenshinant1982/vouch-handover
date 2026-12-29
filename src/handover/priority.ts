import type { Entry, Flag, Priority, State } from "./types.js";

const DEPARTURE = /check(s|ed)?[- ]?out|leaving|\bleft\b|flight|退房/i;
type Ctx = { family: Entry["family"]; flags: Flag[]; openTexts: string[] };
type Rule = { name: string; when: (c: Ctx) => boolean; priority: Priority };

/** First matching rule wins. Only used for threads that are still open. */
const OPEN_RULES: Rule[] = [
  { name: "untrusted_instruction_cap", when: (c) => c.flags.some((f) => f.type === "untrusted_instruction"), priority: "pending" },
  { name: "compliance_or_money", when: (c) => c.family === "compliance" || c.family === "money", priority: "act" },
  { name: "contradiction", when: (c) => c.flags.some((f) => f.type === "contradiction"), priority: "act" },
  { name: "guest_departing", when: (c) => c.family === "stay" || c.openTexts.some((t) => DEPARTURE.test(t)), priority: "act" },
  { name: "building_or_guest", when: (c) => c.family === "building" || c.family === "guest", priority: "pending" },
  { name: "other_open", when: () => true, priority: "pending" },
];

export function prioritize(args: { entries: Entry[]; flags: Flag[]; state: State }): { priority: Priority; rule: string } {
  const last = args.entries[args.entries.length - 1];
  if (last.status !== "open") return { priority: "fyi", rule: "resolved_or_info" };
  const ctx: Ctx = { family: args.entries[0].family, flags: args.flags, openTexts: args.entries.filter((e) => e.status === "open").map((e) => e.sourceText) };
  const rule = OPEN_RULES.find((r) => r.when(ctx))!;
  return { priority: rule.priority, rule: rule.name };
}
