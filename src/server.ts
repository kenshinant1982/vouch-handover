import express, { type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { requestSchema, issueDetails } from "./schema.js";
import { normalizeEvents } from "./normalize.js";

export const logger = pino({ level: process.env.LOG_LEVEL ?? (process.env.VITEST ? "silent" : "info") });

export function createApp() {
  const app = express();
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers["x-request-id"] as string) || randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/handover", (req, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ reason: "invalid_request" }, "rejected request");
      res.status(400).json({ error: "invalid_request", details: issueDetails(parsed.error) });
      return;
    }
    const body = parsed.data;
    const { included, excluded, warnings } = normalizeEvents(body);
    const tonight = included.filter((e) => e.tonight).map((e) => e.id);
    req.log.info(
      { hotelId: body.hotel.id, morningDate: body.morningDate, included: included.length, excluded: excluded.length, tonight: tonight.length, warnings },
      "handover normalized",
    );
    // Temporary: items and sources are filled by later steps.
    res.json({ morningDate: body.morningDate, items: [], sources: {}, warnings, debug: { included: included.map((e) => e.id), excluded, tonight } });
  });

  const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
  app.use(express.static(publicDir));

  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    const status = typeof err.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status >= 500) req.log.error({ err }, "unhandled error");
    res.status(status).json({ error: status === 400 ? "invalid_json" : status >= 500 ? "internal_error" : "bad_request" });
  };
  app.use(errorHandler);
  return app;
}
