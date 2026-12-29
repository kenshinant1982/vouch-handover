import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server.js";

const app = createApp();

describe("browser view", () => {
  it("GET / serves the HTML page", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("app.js");
  });

  it("GET /sample returns the 26 events and the prose log", async () => {
    const res = await request(app).get("/sample");
    expect(res.status).toBe(200);
    expect(res.body.hotel.id).toBe("lumen-sg");
    expect(res.body.events).toHaveLength(26);
    expect(res.body.proseText).toBe(readFileSync("data/night-logs.md", "utf8"));
  });

  it("sends a same-origin Content-Security-Policy on page, script and sample", async () => {
    for (const url of ["/", "/app.js", "/sample"]) {
      const res = await request(app).get(url);
      expect(res.headers["content-security-policy"], url).toBe("default-src 'self'");
    }
  });

  it("app.js never writes HTML (no innerHTML / insertAdjacentHTML / outerHTML / document.write)", () => {
    const js = readFileSync("public/app.js", "utf8");
    expect(js).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  });

  it("index.html has no inline script or inline handlers (CSP would block them)", () => {
    const html = readFileSync("public/index.html", "utf8");
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });
});
