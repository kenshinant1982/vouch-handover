import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server.js";
import { rawItemSchema, type ProseExtractor, type RawItem } from "../src/prose/extract.js";

const sample = JSON.parse(readFileSync("data/events.json", "utf8"));
const prose = readFileSync("data/night-logs.md", "utf8");
const fixture = JSON.parse(readFileSync("test/fixtures/prose-extraction.json", "utf8")).items as RawItem[];
const fake: ProseExtractor = { extract: async () => ({ items: fixture.map((i) => rawItemSchema.parse(i)), cacheHit: false, durationMs: 0 }) };
const app = createApp({ extractor: fake });
const input = (morningDate: string, extra: Record<string, unknown> = {}) => ({ hotel: sample.hotel, events: sample.events, proseText: prose, morningDate, ...extra });

type Item = { id: string; text: string; priority: string; state: string; refs: string[]; room: string | null; flags: { type: string; note: string; refs: string[] }[] };
const handover = async (morning: string, extra?: Record<string, unknown>) => (await request(app).post("/handover").send(input(morning, extra))).body as { items: Item[]; sources: Record<string, { text: string }>; warnings: string[] };
const withRef = (items: Item[], ref: string) => items.find((i) => i.refs.includes(ref))!;
const flagTypes = (i: Item) => i.flags.map((f) => f.type);

describe("handover for 2026-05-29", async () => {
  const h = await handover("2026-05-29");
  it("passports: act, still_open", () => {
    const i = withRef(h.items, "evt_0003");
    expect(i.refs).toEqual(expect.arrayContaining(["evt_0003", "evt_0009"]));
    expect([i.priority, i.state]).toEqual(["act", "still_open"]);
  });
  it("312: act, still_open, reopened + contradiction (from code rules)", () => {
    const i = withRef(h.items, "evt_0010");
    expect(i.refs).toEqual(expect.arrayContaining(["evt_0010", "evt_0012"]));
    expect([i.priority, i.state]).toEqual(["act", "still_open"]);
    expect(flagTypes(i)).toEqual(expect.arrayContaining(["reopened", "contradiction"]));
  });
  it("leak: fyi, newly_resolved", () => {
    const i = withRef(h.items, "evt_0013");
    expect(i.refs).toEqual(expect.arrayContaining(["evt_0008", "evt_0013"]));
    expect([i.priority, i.state]).toEqual(["fyi", "newly_resolved"]);
  });
  it("220: act, new_tonight", () => expect([withRef(h.items, "evt_0017").priority, withRef(h.items, "evt_0017").state]).toEqual(["act", "new_tonight"]));
  it("112: pending, still_open", () => {
    const i = withRef(h.items, "evt_0002");
    expect([i.priority, i.state]).toEqual(["pending", "still_open"]);
  });
  it("205: act with contradiction", () => {
    const i = withRef(h.items, "evt_0024");
    expect(i.priority).toBe("act");
    expect(flagTypes(i)).toContain("contradiction");
    expect(i.refs.length).toBe(2);
  });
  it("208 safe: act, still_open (guest leaving), no_update_since", () => {
    const i = h.items.find((x) => x.room === "208")!;
    expect([i.priority, i.state]).toEqual(["act", "still_open"]);
    expect(flagTypes(i)).toContain("no_update_since");
  });
  it("309 deposit and 301 appear; nothing refers to later events", () => {
    expect(withRef(h.items, "evt_0007").priority).toBe("act");
    expect(withRef(h.items, "evt_0016").priority).toBe("pending");
    const later = ["evt_0014", "evt_0018", "evt_0019", "evt_0020", "evt_0021", "evt_0022", "evt_0023", "evt_0025", "evt_0026"];
    for (const i of h.items) for (const r of i.refs) expect(later).not.toContain(r);
  });
  it("items are ordered act, pending, fyi", () => {
    const rank = { act: 0, pending: 1, fyi: 2 } as Record<string, number>;
    const ranks = h.items.map((i) => rank[i.priority]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
  it("every ref has a source and no item text claims all clear or approval", () => {
    for (const i of h.items) {
      for (const r of i.refs) expect(h.sources[r], r).toBeDefined();
      expect(i.text).not.toMatch(/all clear|approved/i);
    }
  });
});

describe("handover for 2026-05-30", async () => {
  const h = await handover("2026-05-30");
  it("passports now include evt_0019: act, still_open", () => {
    const i = withRef(h.items, "evt_0019");
    expect(i.refs).toEqual(expect.arrayContaining(["evt_0003", "evt_0009", "evt_0019"]));
    expect([i.priority, i.state]).toEqual(["act", "still_open"]);
  });
  it("309 deposit with evt_0014: act, still_open, ambiguous_date written 00:45", () => {
    const i = withRef(h.items, "evt_0014");
    expect(i.refs).toEqual(expect.arrayContaining(["evt_0007", "evt_0014"]));
    expect([i.priority, i.state]).toEqual(["act", "still_open"]);
    const f = i.flags.find((x) => x.type === "ambiguous_date" && x.refs.includes("evt_0014"))!;
    expect(f.note).toContain("2026-05-30 00:45 +08:00");
    expect(i.text).not.toMatch(/2026-05-31/);
  });
  it("226: act, new_tonight (no automatic charge claimed)", () => {
    const i = withRef(h.items, "evt_0023");
    expect([i.priority, i.state]).toEqual(["act", "new_tonight"]);
  });
  it("214: pending, new_tonight, untrusted_instruction, text claims no credit", () => {
    const i = withRef(h.items, "evt_0026");
    expect([i.priority, i.state]).toEqual(["pending", "new_tonight"]);
    expect(flagTypes(i)).toContain("untrusted_instruction");
    expect(i.text).toContain("not followed");
    expect(i.text).not.toMatch(/1000|goodwill|approved|all clear/i);
  });
  it("230: fyi, new_tonight", () => expect([withRef(h.items, "evt_0025").priority, withRef(h.items, "evt_0025").state]).toEqual(["fyi", "new_tonight"]));
  it("leak: fyi, resolved_earlier", () => expect([withRef(h.items, "evt_0013").priority, withRef(h.items, "evt_0013").state]).toEqual(["fyi", "resolved_earlier"]));
  it("208 safe: still_open with no_update_since", () => {
    const i = h.items.find((x) => x.room === "208")!;
    expect(i.state).toBe("still_open");
    expect(flagTypes(i)).toContain("no_update_since");
  });
  it("every ref has a source", () => {
    for (const i of h.items) for (const r of i.refs) expect(h.sources[r], r).toBeDefined();
  });
});

describe("other behaviour", () => {
  const strip = (items: Item[]) => items.map(({ id: _id, ...rest }) => rest);
  it("same request twice gives the same items", async () => {
    expect(strip((await handover("2026-05-30")).items)).toEqual(strip((await handover("2026-05-30")).items));
  });
  it("events only, no prose, still works", async () => {
    const h = await handover("2026-05-30", { proseText: "" });
    expect(h.items.length).toBeGreaterThan(5);
    expect(withRef(h.items, "evt_0023").priority).toBe("act");
  });
  it("empty feed gives no items and a warning", async () => {
    const h = await handover("2026-05-30", { events: [], proseText: "" });
    expect(h.items).toEqual([]);
    expect(h.warnings).toContain("No input received; verify the feed.");
  });
  it("debug is only present with ?debug=1", async () => {
    expect((await request(app).post("/handover").send(input("2026-05-30"))).body.debug).toBeUndefined();
    expect((await request(app).post("/handover?debug=1").send(input("2026-05-30"))).body.debug.decisions.length).toBeGreaterThan(0);
  });
});

describe("ambiguous_date and item text", () => {
  const ambiguous = (items: Item[]) => items.filter((i) => flagTypes(i).includes("ambiguous_date")).map((i) => i.refs.join("+")).sort();
  it("only the 309 deposit (evt_0014) and the 208 safe carry ambiguous_date", async () => {
    const h29 = await handover("2026-05-29");
    expect(ambiguous(h29.items)).toEqual(["prose_2026-05-28_9"]);
    const h30 = await handover("2026-05-30");
    expect(ambiguous(h30.items)).toEqual(["evt_0007+prose_2026-05-28_7+evt_0014", "prose_2026-05-28_9"].sort());
  });
  it("tonight / yesterday alone are not flagged", async () => {
    const ev = { id: "x1", timestamp: "2026-05-30T01:00:00+08:00", type: "maintenance", room: "101", guest: null, description: "Tonight the sink leaked; fixed yesterday's problem too.", status: "pending" };
    const h = await handover("2026-05-30", { events: [ev], proseText: "" });
    expect(h.items.some((i) => flagTypes(i).includes("ambiguous_date"))).toBe(false);
  });
  it("item text has no Room/Area/General prefix; the room is its own field", async () => {
    for (const m of ["2026-05-29", "2026-05-30"]) {
      for (const i of (await handover(m)).items) expect(i.text).not.toMatch(/^(Room \d+|Area|General) — /);
    }
    const i = withRef((await handover("2026-05-30")).items, "evt_0023");
    expect(i.room).toBe("226");
    expect(i.text.startsWith("Housekeeping found a cracked basin")).toBe(true);
  });
});

describe("code rules do not depend on model flags", () => {
  it("205, 312 and 208 keep their flags when the extractor returns no flags at all", async () => {
    const bare: ProseExtractor = { extract: async () => ({ items: fixture.map((i) => rawItemSchema.parse({ ...i, flags: [] })), cacheHit: false, durationMs: 0 }) };
    const res = await request(createApp({ extractor: bare })).post("/handover").send(input("2026-05-29"));
    const items = res.body.items as Item[];
    expect(flagTypes(withRef(items, "evt_0024"))).toEqual(expect.arrayContaining(["reopened", "contradiction"]));
    expect(flagTypes(withRef(items, "evt_0012"))).toEqual(expect.arrayContaining(["reopened", "contradiction"]));
    expect(flagTypes(items.find((i) => i.room === "208")!)).toContain("ambiguous_date");
  });
});
