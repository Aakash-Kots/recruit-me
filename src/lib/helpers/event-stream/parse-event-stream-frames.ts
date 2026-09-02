import type { EventStreamFrame, EventStreamParse } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EventStreamField = {
  name: string;
  value: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Split one `field: value` line, dropping the single optional space after the colon. */
function toField(line: string): EventStreamField {
  const colon = line.indexOf(":");
  if (colon === -1) return { name: line, value: "" };

  const raw = line.slice(colon + 1);
  return {
    name: line.slice(0, colon),
    value: raw.startsWith(" ") ? raw.slice(1) : raw,
  };
}

/** Fold one frame's lines into an event and its concatenated data. */
function toFrame(block: string): EventStreamFrame | null {
  const fields = block
    .split("\n")
    // A line starting with a colon is a comment, which is what heartbeats are.
    .filter((line) => line.length > 0 && !line.startsWith(":"))
    .map(toField);

  const event = fields.find((field) => field.name === "event")?.value ?? "";
  const data = fields
    .filter((field) => field.name === "data")
    .map((field) => field.value)
    .join("\n");

  if (event.length === 0 && data.length === 0) return null;
  return { event, data };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Pull every complete frame out of an accumulating buffer, keeping the tail. */
export function parseEventStreamFrames(buffer: string): EventStreamParse {
  // A trailing CR may be the first half of a CRLF still in flight. Normalising
  // it now would invent a blank line and split one frame into two.
  const hasPendingCarriageReturn = buffer.endsWith("\r");
  const settled = hasPendingCarriageReturn ? buffer.slice(0, -1) : buffer;
  const blocks = settled.replace(/\r\n|\r/g, "\n").split("\n\n");

  const tail = blocks.at(-1) ?? "";
  const frames = blocks
    .slice(0, -1)
    .map(toFrame)
    .filter((frame): frame is EventStreamFrame => frame !== null);

  return {
    frames,
    remainder: hasPendingCarriageReturn ? `${tail}\r` : tail,
  };
}
