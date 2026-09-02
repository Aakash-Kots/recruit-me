import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import { decodeEventStreamMessage } from "@/lib/helpers/event-stream/decode-event-stream-message";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const testSchema = z.object({ name: z.string() });

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("decodeEventStreamMessage", () => {
  test("a valid payload decodes to a typed message", () => {
    const event = decodeEventStreamMessage(
      { event: "stage", data: '{"name":"recall"}' },
      testSchema,
    );

    expect(event).toEqual({
      kind: EventStreamClientEventKind.Message,
      event: "stage",
      data: { name: "recall" },
    });
  });

  // Lifecycle events are the envelope's, so a domain schema never has to model
  // termination — these two are handled before the schema runs at all.
  test("the done event completes without consulting the schema", () => {
    expect(decodeEventStreamMessage({ event: "done", data: "{}" }, testSchema)).toEqual(
      { kind: EventStreamClientEventKind.Completed },
    );
  });

  test("the error event surfaces its message", () => {
    expect(
      decodeEventStreamMessage(
        { event: "error", data: '{"message":"Voyage is unreachable."}' },
        testSchema,
      ),
    ).toEqual({
      kind: EventStreamClientEventKind.Failed,
      message: "Voyage is unreachable.",
    });
  });

  test("an error event with an unreadable payload still fails safely", () => {
    const event = decodeEventStreamMessage(
      { event: "error", data: "not json" },
      testSchema,
    );

    expect(event.kind).toBe(EventStreamClientEventKind.Failed);
  });

  test("malformed JSON fails rather than throwing", () => {
    const event = decodeEventStreamMessage(
      { event: "stage", data: "{oops" },
      testSchema,
    );

    expect(event.kind).toBe(EventStreamClientEventKind.Failed);
  });

  test("a payload that misses the schema fails rather than reaching the caller", () => {
    const event = decodeEventStreamMessage(
      { event: "stage", data: '{"name":42}' },
      testSchema,
    );

    expect(event.kind).toBe(EventStreamClientEventKind.Failed);
  });
});
