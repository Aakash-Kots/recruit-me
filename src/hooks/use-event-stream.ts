"use client";

import { useEffect } from "react";
import type { ZodType } from "zod/v4";
import {
  EventStreamClientEventKind,
  EventStreamReadOutcomeKind,
} from "@/lib/enums/event-stream";
import { readEventStream } from "@/lib/helpers/event-stream/read-event-stream";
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
      const outcome = await readEventStream({
        url: streamUrl,
        schema,
        signal: controller.signal,
        onMessage: ({ event, data }) =>
          onEvent({ kind: EventStreamClientEventKind.Message, event, data }),
      });

      switch (outcome.kind) {
        case EventStreamReadOutcomeKind.Completed:
          onEvent({ kind: EventStreamClientEventKind.Completed });
          return;
        case EventStreamReadOutcomeKind.Failed:
          onEvent({
            kind: EventStreamClientEventKind.Failed,
            message: outcome.message,
          });
          return;
        case EventStreamReadOutcomeKind.Aborted:
          return;
      }
    }

    void readStream(url);

    // This is the spend control: without it a remount opens a second stream and
    // pays for a second rerank.
    return () => controller.abort();
  }, [url, schema, onEvent]);
}
