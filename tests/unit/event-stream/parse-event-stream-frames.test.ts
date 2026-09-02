import { describe, expect, test } from "vitest";
import { EVENT_STREAM_HEARTBEAT_FRAME } from "@/lib/constants/event-stream";
import { encodeEventStreamFrame } from "@/lib/helpers/event-stream/encode-event-stream-frame";
import { parseEventStreamFrames } from "@/lib/helpers/event-stream/parse-event-stream-frames";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Feed a payload through the parser one character at a time. */
function parseCharByChar(payload: string) {
  return [...payload].reduce<{ frames: string[]; buffer: string }>(
    (state, character) => {
      const parsed = parseEventStreamFrames(state.buffer + character);
      return {
        frames: [...state.frames, ...parsed.frames.map((frame) => frame.event)],
        buffer: parsed.remainder,
      };
    },
    { frames: [], buffer: "" },
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseEventStreamFrames", () => {
  test("an empty buffer yields nothing", () => {
    expect(parseEventStreamFrames("")).toEqual({ frames: [], remainder: "" });
  });

  test("a complete frame is decoded and leaves no remainder", () => {
    const parsed = parseEventStreamFrames("event: stage\ndata: {\"a\":1}\n\n");

    expect(parsed.frames).toEqual([{ event: "stage", data: '{"a":1}' }]);
    expect(parsed.remainder).toBe("");
  });

  test("an unterminated frame is held back in full", () => {
    const parsed = parseEventStreamFrames("event: stage\ndata: {\"a\":1}\n");

    expect(parsed.frames).toEqual([]);
    expect(parsed.remainder).toBe("event: stage\ndata: {\"a\":1}\n");
  });

  test("several frames in one chunk all come out, in order", () => {
    const chunk = [
      encodeEventStreamFrame("stage", { name: "recall" }),
      encodeEventStreamFrame("stage", { name: "rerank" }),
      encodeEventStreamFrame("done", {}),
    ].join("");

    expect(
      parseEventStreamFrames(chunk).frames.map((frame) => frame.event),
    ).toEqual(["stage", "stage", "done"]);
  });

  // The property the whole incremental design rests on: the network decides
  // where chunks split, and a frame boundary is never guaranteed to align.
  test("a frame split across chunk boundaries survives reassembly", () => {
    const payload = [
      encodeEventStreamFrame("stage", { name: "recall", hits: 42 }),
      encodeEventStreamFrame("done", {}),
    ].join("");

    expect(parseCharByChar(payload).frames).toEqual(["stage", "done"]);
  });

  test("multiple data lines concatenate with a newline", () => {
    const parsed = parseEventStreamFrames("event: note\ndata: one\ndata: two\n\n");

    expect(parsed.frames[0]?.data).toBe("one\ntwo");
  });

  test("heartbeat comment frames produce no events", () => {
    const parsed = parseEventStreamFrames(
      `${EVENT_STREAM_HEARTBEAT_FRAME}${encodeEventStreamFrame("done", {})}`,
    );

    expect(parsed.frames.map((frame) => frame.event)).toEqual(["done"]);
  });

  test("CRLF line endings decode identically to LF", () => {
    const parsed = parseEventStreamFrames("event: stage\r\ndata: {}\r\n\r\n");

    expect(parsed.frames).toEqual([{ event: "stage", data: "{}" }]);
    expect(parsed.remainder).toBe("");
  });

  // A lone trailing CR is ambiguous: normalising it early invents a blank line
  // and splits one frame into two unparseable halves.
  test("a trailing carriage return is held back until its newline arrives", () => {
    const first = parseEventStreamFrames("event: stage\r\ndata: {}\r");
    expect(first.frames).toEqual([]);
    expect(first.remainder.endsWith("\r")).toBe(true);

    const second = parseEventStreamFrames(`${first.remainder}\n\r\n`);
    expect(second.frames).toEqual([{ event: "stage", data: "{}" }]);
  });

  test("only one space after the colon is stripped", () => {
    const parsed = parseEventStreamFrames("event: note\ndata:  padded\n\n");

    expect(parsed.frames[0]?.data).toBe(" padded");
  });

  test("a field with no space after the colon keeps its value", () => {
    const parsed = parseEventStreamFrames("event:note\ndata:tight\n\n");

    expect(parsed.frames[0]).toEqual({ event: "note", data: "tight" });
  });
});
