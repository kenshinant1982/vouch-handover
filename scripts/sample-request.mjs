// Prints a POST /handover request body built from data/ for the given morning (default 2026-05-30).
// Usage: node scripts/sample-request.mjs 2026-05-30 | curl -s -X POST <URL>/handover -H "Content-Type: application/json" --data-binary @-
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const morningDate = process.argv[2] ?? "2026-05-30";
const { hotel, events } = JSON.parse(readFileSync(path.join(root, "data", "events.json"), "utf8"));
const proseText = readFileSync(path.join(root, "data", "night-logs.md"), "utf8");
process.stdout.write(JSON.stringify({ hotel: { id: hotel.id, name: hotel.name, timezone: hotel.timezone }, events, proseText, morningDate }));
