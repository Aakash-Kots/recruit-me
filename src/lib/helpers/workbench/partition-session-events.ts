import { sessionEventInputSchema, type SessionEventInput } from "@/lib/schemas";
import type { PartitionedSessionEvents } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Parsed one at a time so a single malformed event is dropped rather than
// failing the batch: a retry would carry the same bad event forever.
/** Split a raw batch into the events that parse and a count of those that do not. */
export function partitionSessionEvents(
  rawEvents: readonly unknown[],
): PartitionedSessionEvents {
  const events: SessionEventInput[] = [];

  for (const rawEvent of rawEvents) {
    const parsed = sessionEventInputSchema.safeParse(rawEvent);
    if (parsed.success) events.push(parsed.data);
  }

  return { events, rejectedCount: rawEvents.length - events.length };
}
