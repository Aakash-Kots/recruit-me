import type { ZodType } from "zod/v4";
import {
  EventStreamClientEventKind,
  EventStreamLifecycle,
} from "@/lib/enums/event-stream";
import { eventStreamErrorSchema } from "@/lib/schemas";
import type {
  EventStreamClientEvent,
  EventStreamFrame,
} from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse a frame's data field, treating malformed JSON as absent rather than fatal. */
function toPayload(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lifecycle events are handled before the caller's schema runs, so a domain
// event union never has to model termination or failure alongside its payloads.
/** Turn one raw frame into the typed event a subscriber should act on. */
export function decodeEventStreamMessage<TData>(
  frame: EventStreamFrame,
  schema: ZodType<TData>,
): EventStreamClientEvent<TData> {
  if (frame.event === EventStreamLifecycle.Done) {
    return { kind: EventStreamClientEventKind.Completed };
  }

  if (frame.event === EventStreamLifecycle.Error) {
    const failure = eventStreamErrorSchema.safeParse(toPayload(frame.data));
    return {
      kind: EventStreamClientEventKind.Failed,
      message: failure.success ? failure.data.message : "The stream failed.",
    };
  }

  const parsed = schema.safeParse(toPayload(frame.data));
  if (!parsed.success) {
    return {
      kind: EventStreamClientEventKind.Failed,
      message: `Received an unreadable ${frame.event} event.`,
    };
  }

  return {
    kind: EventStreamClientEventKind.Message,
    event: frame.event,
    data: parsed.data,
  };
}
