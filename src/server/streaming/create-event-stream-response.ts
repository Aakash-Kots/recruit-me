import {
  EVENT_STREAM_FALLBACK_ERROR_MESSAGE,
  EVENT_STREAM_HEADERS,
  EVENT_STREAM_HEARTBEAT_FRAME,
  EVENT_STREAM_HEARTBEAT_INTERVAL_MS,
} from "@/lib/constants/event-stream";
import { EventStreamLifecycle } from "@/lib/enums/event-stream";
import { encodeEventStreamFrame } from "@/lib/helpers/event-stream/encode-event-stream-frame";
import type { EventStreamMessage } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateEventStreamResponseInput<TEvent extends string, TData> = {
  messages: AsyncGenerator<EventStreamMessage<TEvent, TData>>;
  /** The request's signal, so a closed tab stops work rather than just output. */
  signal: AbortSignal;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// No "server-only" and no Next.js imports on purpose: this is web-standard
// Request/Response, so the Hono server can host a stream with the same helper.
/** Wrap a generator of typed messages as a Server-Sent Events response. */
export function createEventStreamResponse<TEvent extends string, TData>({
  messages,
  signal,
}: CreateEventStreamResponseInput<TEvent, TData>): Response {
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Every enqueue races the consumer going away, and a stream nobody is
      // reading has nothing left to report, so a throw here is the end state.
      const write = (frame: string) => {
        try {
          controller.enqueue(encoder.encode(frame));
        } catch {
          return;
        }
      };

      heartbeat = setInterval(
        () => write(EVENT_STREAM_HEARTBEAT_FRAME),
        EVENT_STREAM_HEARTBEAT_INTERVAL_MS,
      );

      try {
        for await (const message of messages) {
          // Returning here also runs the generator's own cleanup, which is what
          // stops the next pipeline stage from being paid for.
          if (signal.aborted) return;
          write(encodeEventStreamFrame(message.event, message.data));
        }
        write(encodeEventStreamFrame(EventStreamLifecycle.Done, {}));
      } catch {
        write(
          encodeEventStreamFrame(EventStreamLifecycle.Error, {
            message: EVENT_STREAM_FALLBACK_ERROR_MESSAGE,
          }),
        );
      } finally {
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Already closed by the consumer disconnecting.
        }
      }
    },
    cancel() {
      clearInterval(heartbeat);
    },
  });

  return new Response(body, { headers: EVENT_STREAM_HEADERS });
}
