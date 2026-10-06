import { EVENT_STREAM_CONTENT_TYPE } from "@/lib/constants/event-stream";
import {
  EventStreamClientEventKind,
  EventStreamReadOutcomeKind,
} from "@/lib/enums/event-stream";
import { decodeEventStreamMessage } from "@/lib/helpers/event-stream/decode-event-stream-message";
import { parseEventStreamFrames } from "@/lib/helpers/event-stream/parse-event-stream-frames";
import type {
  EventStreamReadOutcome,
  ReadEventStreamInput,
} from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// It reads once and never reconnects, so each caller decides whether a dropped
// stream is worth opening again.
/** Read an SSE response frame by frame, validating each payload, until it ends or the signal aborts. */
export async function readEventStream<TData>({
  url,
  headers,
  schema,
  signal,
  onMessage,
}: ReadEventStreamInput<TData>): Promise<EventStreamReadOutcome> {
  try {
    const response = await fetch(url, {
      signal,
      headers: { Accept: EVENT_STREAM_CONTENT_TYPE, ...headers },
    });

    if (!response.ok || response.body === null) {
      return {
        kind: EventStreamReadOutcomeKind.Failed,
        message: `The stream could not be opened (${response.status}).`,
        status: response.status,
      };
    }

    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "";

    for (;;) {
      const chunk = await reader.read();
      // The body ended without a done or error frame, which means something
      // between us and the server closed it — a proxy idle reap or a function
      // timeout. Settling here is what stops the caller waiting on a lifecycle
      // event that is never going to arrive.
      if (chunk.done) return { kind: EventStreamReadOutcomeKind.Completed };

      // A frame can straddle any chunk boundary, so the tail carries over.
      const parsed = parseEventStreamFrames(buffer + chunk.value);
      buffer = parsed.remainder;

      for (const frame of parsed.frames) {
        const event = decodeEventStreamMessage(frame, schema);
        if (event.kind === EventStreamClientEventKind.Message) {
          onMessage({ event: event.event, data: event.data });
          continue;
        }

        await reader.cancel();
        return event.kind === EventStreamClientEventKind.Completed
          ? { kind: EventStreamReadOutcomeKind.Completed }
          : {
              kind: EventStreamReadOutcomeKind.Failed,
              message: event.message,
              status: null,
            };
      }
    }
  } catch {
    // An abort is the caller cleaning up, not a failure worth reporting.
    if (signal.aborted) return { kind: EventStreamReadOutcomeKind.Aborted };
    return {
      kind: EventStreamReadOutcomeKind.Failed,
      message: "The connection was lost.",
      status: null,
    };
  }
}
