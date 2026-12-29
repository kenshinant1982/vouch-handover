export type Family = "money" | "compliance" | "building" | "guest" | "stay" | "other";
export type Status = "open" | "resolved" | "info";
export type Flag = { type: string; note: string; refs: string[] };

/** One event or verified prose item, normalized for reconciliation. */
export type Entry = {
  ref: string;
  kind: "event" | "prose";
  shiftMorning: string;
  /** null for prose: it has no clock time, so it sorts at the end of its night. */
  instantMs: number | null;
  room: string | null;
  mentionedRooms: string[];
  family: Family;
  status: Status;
  /** Text shown in the item (event description, or the validated prose summary). */
  text: string;
  /** Original wording, used for regex checks (event description or prose quote). */
  sourceText: string;
  flags: Flag[];
  relatesTo: string[];
};

export type Thread = { entries: Entry[] };

export type State = "still_open" | "newly_resolved" | "new_tonight" | "resolved_earlier";
export type Priority = "act" | "pending" | "fyi";

export type HandoverItem = {
  id: string;
  text: string;
  priority: Priority;
  state: State;
  refs: string[];
  room: string | null;
  flags: Flag[];
};
