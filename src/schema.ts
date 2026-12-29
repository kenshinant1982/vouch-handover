import { z } from "zod";
import { isRealDate, parseHotelOffset, parseTimestamp } from "./time.js";

const nullableString = z.string().nullish().transform((v) => v ?? null);

const hotel = z.looseObject({
  id: z.string().min(1),
  name: z.string(),
  timezone: z.string().refine((v) => parseHotelOffset(v) !== null, {
    message: "must be an offset like +08:00 between -12:00 and +14:00",
  }),
});

const event = z.looseObject({
  id: z.string().min(1),
  timestamp: z.string().refine((v) => parseTimestamp(v) !== null, {
    message: "must be a real ISO 8601 date-time with an offset (Z or +HH:MM)",
  }),
  type: z.string(),
  room: nullableString,
  guest: nullableString,
  description: z.string(),
  status: z.string(),
});

export const requestSchema = z
  .object({
    hotel,
    events: z.array(event),
    proseText: z.string(),
    morningDate: z.string().refine(isRealDate, { message: "must be a real date as YYYY-MM-DD" }),
  })
  .superRefine((req, ctx) => {
    const seen = new Set<string>();
    req.events.forEach((e, i) => {
      if (seen.has(e.id)) ctx.addIssue({ code: "custom", path: ["events", i, "id"], message: `duplicate event id ${e.id}` });
      seen.add(e.id);
    });
  });

export type HandoverRequest = z.infer<typeof requestSchema>;
export type InputEvent = HandoverRequest["events"][number];

export function issueDetails(err: z.ZodError) {
  return err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}
