import type { Express } from "express";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Root of the repo, so data files are found from both src/ (tsx) and dist/ (node).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Static page: only same-origin scripts, styles and fetches. Blocks inline script even if a
// source text ever slipped into the DOM as HTML.
export const CSP = "default-src 'self'";

/**
 * Installs the browser-view pieces on an Express app:
 *  - CSP header on every response (the pages and the JSON alike),
 *  - GET /sample: { hotel, events, proseText } read from data/ at request time.
 * Static files are served by the app itself (public/).
 */
export function installBrowser(app: Express): void {
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", CSP);
    next();
  });

  app.get("/sample", async (req, res) => {
    try {
      const [eventsRaw, proseText] = await Promise.all([
        readFile(path.join(root, "data", "events.json"), "utf8"),
        readFile(path.join(root, "data", "night-logs.md"), "utf8"),
      ]);
      const data = JSON.parse(eventsRaw) as { hotel: { id: string; name: string; timezone: string }; events: unknown[] };
      const { id, name, timezone } = data.hotel;
      res.json({ hotel: { id, name, timezone }, events: data.events, proseText });
    } catch (err) {
      req.log.error({ err }, "sample data unavailable");
      res.status(500).json({ error: "sample_unavailable" });
    }
  });
}

