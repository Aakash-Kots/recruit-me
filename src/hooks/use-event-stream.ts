"use client";

import { useEffect } from "react";
import type { ZodType } from "zod/v4";
import { EVENT_STREAM_CONTENT_TYPE } from "@/lib/constants/event-stream";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import { decodeEventStreamMessage } from "@/lib/helpers/event-stream/decode-event-stream-message";
import { parseEventStreamFrames } from "@/lib/helpers/event-stream/parse-event-stream-frames";
import type { EventStreamClientEvent } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseEventStreamInput<TData> = {
  /** Null leaves the hook idle; a new URL tears the stream down and restarts it. */
  url: string | null;
  schema: ZodType<TData>;
  /** Must be referentially stable — a new identity restarts the stream. */
  onEvent: (event: EventStreamClientEvent<TData>) => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Deliberately not EventSource. EventSource reconnects on its own, and every
// reconnect here re-runs a paid pipeline, so a backgrounded tab would become a
// spend loop. fetch has a lifecycle we control and aborts on unmount.
/** Subscribe to a Server-Sent Events endpoint, validating every payload. */
export function useEventStream<TData>({
  url,
  schema,
  onEvent,
}: UseEventStreamInput<TData>): void {
  // The external system is the stream reader and its AbortController.
  useEffect(() => {
    if (url === null) return;

    const controller = new AbortController();

    async function readStream(streamUrl: string) {
      try {
        const response = await fetch(streamUrl, {
          signal: controller.signal,
          headers: { Accept: EVENT_STREAM_CONTENT_TYPE },
        });

        if (!response.ok || response.body === null) {
          onEvent({
            kind: EventStreamClientEventKind.Failed,
            message: `The stream could not be opened (${response.status}).`,
          });
          return;
        }

        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "";

        for (;;) {
          const chunk = await reader.read();
          // The body ended without a done or error frame, which means something
          // between us and the server closed it — a proxy idle reap or a
          // function timeout. Settling here is what stops the caller waiting on
          // a lifecycle event that is never going to arrive.
          if (chunk.done) {
            onEvent({ kind: EventStreamClientEventKind.Completed });
            return;
          }

          // A frame can straddle any chunk boundary, so the tail carries over.
          const parsed = parseEventStreamFrames(buffer + chunk.value);
          buffer = parsed.remainder;

          for (const frame of parsed.frames) {
            const event = decodeEventStreamMessage(frame, schema);
            onEvent(event);

            if (event.kind !== EventStreamClientEventKind.Message) {
              await reader.cancel();
              return;
            }
          }
        }
      } catch {
        // An abort is this effect cleaning up, not a failure worth reporting.
        if (controller.signal.aborted) return;
        onEvent({
          kind: EventStreamClientEventKind.Failed,
          message: "The connection was lost.",
        });
      }
    }

    void readStream(url);

    // This is the spend control: without it a remount opens a second stream and
    // pays for a second rerank.
    return () => controller.abort();
  }, [url, schema, onEvent]);
}
