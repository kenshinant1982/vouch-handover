import type { NormalizedEvent } from "../normalize.js";
import { cutoffMs } from "../time.js";
import type { Candidate, ProseExtractor } from "./extract.js";
import { splitProse } from "./split.js";
import { looksLikeInstruction, verifyBlock, type ProseItem, type Source } from "./verify.js";

type Log = { info(o: object, msg?: string): void; warn(o: object, msg?: string): void };

export type ProseResult = {
  items: ProseItem[];
  sources: Record<string, Source>;
  warnings: string[];
  excludedBlocks: { header: string; morning: string; reason: "after_cutoff" }[];
  eventFlags: Record<string, string[]>;
};

/** Events and prose: split, extract (LLM), verify in code. Throws GenerationError when the LLM fails. */
export async function processProse(args: {
  proseText: string;
  morningDate: string;
  hotelId: string;
  timezone: string;
  events: NormalizedEvent[];
  extractor: ProseExtractor;
  log: Log;
}): Promise<ProseResult> {
  const { proseText, morningDate, hotelId, timezone, events, extractor, log } = args;
  const result: ProseResult = { items: [], sources: {}, warnings: [], excludedBlocks: [], eventFlags: {} };

  for (const e of events) {
    result.sources[e.id] = { text: e.description, kind: "event" };
    if (looksLikeInstruction(e.description)) {
      result.eventFlags[e.id] = ["untrusted_instruction"];
      result.warnings.push(`Event ${e.id} contains text that looks like an instruction; treated as data and not followed.`);
      log.warn({ hotelId, morningDate, event: e.id, reason: "untrusted_instruction" }, "instruction-like text in event");
    }
  }

  for (const block of splitProse(proseText, morningDate)) {
    if (block.morning === null) {
      result.warnings.push("prose log without a recognizable night date; not placed on a shift");
      log.warn({ hotelId, morningDate, header: block.header, chars: block.text.length }, "prose block without date");
      continue;
    }
    if (block.morning > morningDate) {
      result.excludedBlocks.push({ header: block.header, morning: block.morning, reason: "after_cutoff" });
      log.info({ hotelId, morningDate, night: block.morning, reason: "after_cutoff" }, "prose block excluded");
      continue;
    }

    const endOfNight = cutoffMs(block.morning, timezone);
    const candidates: Candidate[] = events
      .filter((e) => e.instantMs < endOfNight)
      .map((e) => ({ id: e.id, room: e.room, type: e.type, description: e.description.slice(0, 200) }));

    const res = await extractor.extract({ morning: block.morning, text: block.text }, candidates, { hotelId, morningDate });
    const v = verifyBlock({ night: block.morning, text: block.text, items: res.items, events, timezone });

    result.items.push(...v.items);
    Object.assign(result.sources, v.sources);
    result.warnings.push(...v.warnings);
    for (const it of v.items) {
      if (it.flags.includes("untrusted_instruction")) result.warnings.push(`Prose ${it.id} contains text that looks like an instruction; treated as data and not followed.`);
    }
    log.info(
      {
        hotelId, morningDate, night: block.morning, proposed: res.items.length, items: v.items.length,
        droppedQuotes: v.dropped, rejectedLinks: v.rejectedLinks, uncoveredLines: v.uncovered,
        llmMs: res.durationMs, cacheHit: res.cacheHit,
      },
      "prose block verified",
    );
  }
  return result;
}
