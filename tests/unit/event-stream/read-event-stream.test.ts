import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { EVENT_STREAM_CONTENT_TYPE } from "@/lib/constants/event-stream";
import {
  EventStreamLifecycle,
  EventStreamReadOutcomeKind,
} from "@/lib/enums/event-stream";
import { encodeEventStreamFrame } from "@/lib/helpers/event-stream/encode-event-stream-frame";
import { readEventStream } from "@/lib/helpers/event-stream/read-event-stream";
import type { EventStreamMessage } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TickData = {
  count: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STREAM_URL = "https://api.example.test/stream";
const TICK_EVENT = "tick";
const tickSchema = z.object({ count: z.number() });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A response whose body delivers each chunk in turn, then ends unless held open. */
function toStreamResponse(chunks: string[], isHeldOpen = false): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!isHeldOpen) controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": EVENT_STREAM_CONTENT_TYPE },
  });
}

/** Read the stream at STREAM_URL, collecting every message it delivers. */
async function readCollecting(signal = new AbortController().signal) {
  const messages: EventStreamMessage<string, TickData>[] = [];
  const outcome = await readEventStream({
    url: STREAM_URL,
    headers: { Authorization: "Bearer token" },
    schema: tickSchema,
    signal,
    onMessage: (message) => messages.push(message),
  });
  return { messages, outcome };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readEventStream", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("sends the caller's headers alongside the stream Accept header", async () => {
    fetchMock.mockResolvedValue(toStreamResponse([]));

    await readCollecting();

    expect(fetchMock).toHaveBeenCalledWith(
      STREAM_URL,
      expect.objectContaining({
        headers: {
          Accept: EVENT_STREAM_CONTENT_TYPE,
          Authorization: "Bearer token",
        },
      }),
    );
  });

  test("delivers frames split across chunks in order, then completes when the body ends", async () => {
    const payload =
      encodeEventStreamFrame(TICK_EVENT, { count: 1 }) +
      encodeEventStreamFrame(TICK_EVENT, { count: 2 });
    fetchMock.mockResolvedValue(
      toStreamResponse([
        payload.slice(0, 9),
        payload.slice(9, 40),
        payload.slice(40),
      ]),
    );

    const { messages, outcome } = await readCollecting();

    expect(messages).toEqual([
      { event: TICK_EVENT, data: { count: 1 } },
      { event: TICK_EVENT, data: { count: 2 } },
    ]);
    expect(outcome).toEqual({ kind: EventStreamReadOutcomeKind.Completed });
  });

  test("a done frame completes the read and nothing after it is delivered", async () => {
    fetchMock.mockResolvedValue(
      toStreamResponse(
        [
          encodeEventStreamFrame(EventStreamLifecycle.Done, {}),
          encodeEventStreamFrame(TICK_EVENT, { count: 1 }),
        ],
        true,
      ),
    );

    const { messages, outcome } = await readCollecting();

    expect(messages).toEqual([]);
    expect(outcome).toEqual({ kind: EventStreamReadOutcomeKind.Completed });
  });

  test("an error frame fails with the server's message and no status", async () => {
    fetchMock.mockResolvedValue(
      toStreamResponse(
        [
          encodeEventStreamFrame(EventStreamLifecycle.Error, {
            message: "Boom.",
          }),
        ],
        true,
      ),
    );

    const { outcome } = await readCollecting();

    expect(outcome).toEqual({
      kind: EventStreamReadOutcomeKind.Failed,
      message: "Boom.",
      status: null,
    });
  });

  test("a frame that fails the schema fails the read", async () => {
    fetchMock.mockResolvedValue(
      toStreamResponse(
        [encodeEventStreamFrame(TICK_EVENT, { count: "one" })],
        true,
      ),
    );

    const { messages, outcome } = await readCollecting();

    expect(messages).toEqual([]);
    expect(outcome).toMatchObject({
      kind: EventStreamReadOutcomeKind.Failed,
      status: null,
    });
  });

  test("a refused response fails with its HTTP status", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    const { outcome } = await readCollecting();

    expect(outcome).toMatchObject({
      kind: EventStreamReadOutcomeKind.Failed,
      status: 401,
    });
  });

  test("a lost connection fails with no status", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const { outcome } = await readCollecting();

    expect(outcome).toEqual({
      kind: EventStreamReadOutcomeKind.Failed,
      message: "The connection was lost.",
      status: null,
    });
  });

  test("aborting mid-read resolves as aborted, not failed", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation((_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(streamController) {
          init?.signal?.addEventListener("abort", () =>
            streamController.error(new DOMException("Aborted", "AbortError")),
          );
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    });

    const reading = readCollecting(controller.signal);
    controller.abort();

    expect((await reading).outcome).toEqual({
      kind: EventStreamReadOutcomeKind.Aborted,
    });
  });
});
