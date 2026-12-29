// Real-LLM check (run by the owner with their own .env): npm run try:prose
// Extracts data/night-logs.md for morning 2026-05-29 and prints what survived verification.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { normalizeEvents } from "../src/normalize.js";
import { requestSchema } from "../src/schema.js";
import { createLlmExtractor } from "../src/prose/extract.js";
import { processProse } from "../src/prose/pipeline.js";

const sample = JSON.parse(readFileSync("data/events.json", "utf8"));
const req = requestSchema.parse({
  hotel: sample.hotel,
  events: sample.events,
  proseText: readFileSync("data/night-logs.md", "utf8"),
  morningDate: "2026-05-29",
});
const { included } = normalizeEvents(req);
const log = { info: (o: object, m?: string) => console.log("LOG", m, JSON.stringify(o)), warn: (o: object, m?: string) => console.log("WARN", m, JSON.stringify(o)) };

const result = await processProse({
  proseText: req.proseText, morningDate: req.morningDate, hotelId: req.hotel.id, timezone: req.hotel.timezone,
  events: included, extractor: createLlmExtractor(), log,
});
console.log("\n=== verified items ===");
for (const it of result.items) console.log(JSON.stringify(it, null, 2));
console.log("\n=== warnings (dropped quotes, rejected links, uncovered lines, instructions) ===");
for (const w of result.warnings) console.log("-", w);
console.log("\nevent flags:", JSON.stringify(result.eventFlags));
