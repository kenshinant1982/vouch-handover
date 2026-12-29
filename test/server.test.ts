import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server.js";

const app = createApp();

describe("server", () => {
  it("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("malformed JSON returns 400 JSON", async () => {
    const res = await request(app).post("/handover").set("content-type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_json");
  });
});
