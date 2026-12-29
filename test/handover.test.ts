import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server.js";
import { shiftMorningOf } from "../src/time.js";

const app = createApp();
const sample = JSON.parse(readFileSync("data/events.json", "utf8"));
const base = (morningDate: string, extra: Record<string, unknown> = {}) => ({
  hotel: sample.hotel,
  events: sample.events,
  proseText: "",
  morningDate,
  ...extra,
});
const post = (body: unknown) => request(app).post("/handover?debug=1").send(body as object);
const ids = (a: number[]) => a.map((n) => `evt_${String(n).padStart(4, "0")}`);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("shiftMorningOf", () => {
  const ms = (s: string) => Date.parse(s);
  it("assigns shifts to the morning that ends them", () => {
    expect(shiftMorningOf(ms("2026-05-28T23:30:00+08:00"), "+08:00")).toBe("2026-05-29");
    expect(shiftMorningOf(ms("2026-05-29T23:40:00+08:00"), "+08:00")).toBe("2026-05-30");
    expect(shiftMorningOf(ms("2026-05-30T05:15:00+08:00"), "+08:00")).toBe("2026-05-30");
    expect(shiftMorningOf(ms("2026-05-29T16:00:00Z"), "+08:00")).toBe("2026-05-30");
  });
});

describe("POST /handover normalization", () => {
  it("morning 2026-05-29: 17 included, 9 excluded", async () => {
    const res = await post(base("2026-05-29"));
    expect(res.status).toBe(200);
    expect(res.body.debug.included).toHaveLength(17);
    expect(res.body.debug.excluded.map((e: { id: string }) => e.id).sort()).toEqual(ids([14, ...range(18, 23), 25, 26]));
    expect([...res.body.debug.tonight].sort()).toEqual(ids([12, 13, 15, 16, 17]));
  });

  it("morning 2026-05-30: all 26 included, 9 tonight, evt_0014 placed by timestamp", async () => {
    const res = await post(base("2026-05-30"));
    expect(res.body.debug.included).toHaveLength(26);
    expect(res.body.debug.excluded).toEqual([]);
    expect([...res.body.debug.tonight].sort()).toEqual(ids([14, ...range(18, 23), 25, 26]));
    const order: string[] = res.body.debug.included;
    // 29 May 23:40 (0018) and 30 May 00:25 (0019) come before 00:45 (0014); 01:30 (0020) after.
    expect(order.indexOf("evt_0014")).toBe(order.indexOf("evt_0019") + 1);
    expect(order.indexOf("evt_0014")).toBe(order.indexOf("evt_0020") - 1);
  });

  it("sorts by instant: evt_0024 before evt_0006", async () => {
    const order: string[] = (await post(base("2026-05-30"))).body.debug.included;
    expect(order.indexOf("evt_0024")).toBeLessThan(order.indexOf("evt_0006"));
  });

  it("empty feed returns 200 with a warning", async () => {
    const res = await post({ hotel: sample.hotel, events: [], proseText: "", morningDate: "2026-05-30" });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toContain("No input received; verify the feed.");
  });

  it("warns when events exist but none belong to the shift", async () => {
    const res = await post(base("2026-06-10"));
    expect(res.body.warnings).toContain("No events logged for the shift ending 2026-06-10 07:00; verify the feed.");
  });

  it("keeps unknown status with a warning, and flags daytime events", async () => {
    const ev = { id: "x1", timestamp: "2026-05-29T14:00:00+08:00", type: "note", description: "d", status: "weird" };
    const res = await post(base("2026-05-30", { events: [ev] }));
    expect(res.status).toBe(200);
    expect(res.body.debug.included).toEqual(["x1"]);
    expect(res.body.warnings.join("|")).toContain('Unknown status "weird" on x1');
    expect(res.body.warnings.join("|")).toContain("outside usual night-shift hours: x1");
  });
});

describe("POST /handover validation", () => {
  const ev = (patch: Record<string, unknown>) => ({ ...sample.events[0], ...patch });
  const cases: [string, unknown][] = [
    ["impossible date", base("2026-02-30")],
    ["wrong date format", base("30-05-2026")],
    ["timestamp without offset", base("2026-05-30", { events: [ev({ timestamp: "2026-05-30T01:00:00" })] })],
    ["timestamp not a date", base("2026-05-30", { events: [ev({ timestamp: "not a date" })] })],
    ["impossible timestamp", base("2026-05-30", { events: [ev({ timestamp: "2026-02-30T01:00:00+08:00" })] })],
    ["numeric room", base("2026-05-30", { events: [ev({ room: 204 })] })],
    ["events not an array", base("2026-05-30", { events: "nope" })],
    ["hotel missing", { events: [], proseText: "", morningDate: "2026-05-30" }],
    ["bad timezone", base("2026-05-30", { hotel: { ...sample.hotel, timezone: "SGT" } })],
    ["timezone out of range", base("2026-05-30", { hotel: { ...sample.hotel, timezone: "+15:00" } })],
    ["duplicate id", base("2026-05-30", { events: [sample.events[0], sample.events[0]] })],
  ];
  it.each(cases)("%s -> 400", async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  it("malformed JSON -> 400", async () => {
    const res = await request(app).post("/handover").set("content-type", "application/json").send("{bad");
    expect(res.status).toBe(400);
  });

  it("missing room/guest become null", async () => {
    const { room: _r, guest: _g, ...rest } = sample.events[0];
    const res = await post(base("2026-05-30", { events: [rest] }));
    expect(res.status).toBe(200);
  });
});
