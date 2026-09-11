import { describe, expect, test } from "vitest";
import {
  WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS,
  WORKBENCH_TERMINAL_PENDING_MAX_CHARS,
} from "@/lib/constants/workbench";
import {
  appendTerminalOutput,
  takeTerminalOutputFrame,
} from "@/lib/helpers/workbench/terminal-output-buffer";
import type { TerminalOutputBuffer } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_BUFFER: TerminalOutputBuffer = { pending: "", droppedChars: 0 };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("appendTerminalOutput", () => {
  test("a short chunk is held whole", () => {
    expect(appendTerminalOutput(EMPTY_BUFFER, "hello")).toEqual({
      pending: "hello",
      droppedChars: 0,
    });
  });

  test("appending leaves the previous state untouched", () => {
    const state: TerminalOutputBuffer = { pending: "a", droppedChars: 0 };
    appendTerminalOutput(state, "b");

    expect(state).toEqual({ pending: "a", droppedChars: 0 });
  });

  // Oldest-first is the right eviction for a terminal: the tail is what the
  // candidate is about to read.
  test("overflow drops the oldest characters and counts exactly how many", () => {
    const full = "x".repeat(WORKBENCH_TERMINAL_PENDING_MAX_CHARS);
    const state = appendTerminalOutput(
      { pending: full, droppedChars: 0 },
      "yz",
    );

    expect(state.droppedChars).toBe(2);
    expect(state.pending).toHaveLength(WORKBENCH_TERMINAL_PENDING_MAX_CHARS);
    expect(state.pending.endsWith("yz")).toBe(true);
  });

  test("drops accumulate across appends", () => {
    const full = "x".repeat(WORKBENCH_TERMINAL_PENDING_MAX_CHARS);
    const once = appendTerminalOutput({ pending: full, droppedChars: 0 }, "y");

    expect(appendTerminalOutput(once, "z").droppedChars).toBe(2);
  });

  test("the newest output always survives an overflow", () => {
    const state = appendTerminalOutput(
      EMPTY_BUFFER,
      `${"x".repeat(WORKBENCH_TERMINAL_PENDING_MAX_CHARS)}TAIL`,
    );

    expect(state.pending.endsWith("TAIL")).toBe(true);
    expect(state.droppedChars).toBe(4);
  });
});

describe("takeTerminalOutputFrame", () => {
  test("a take never exceeds the frame cap", () => {
    const take = takeTerminalOutputFrame({
      pending: "x".repeat(WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS * 3),
      droppedChars: 0,
    });

    expect(take.data).toHaveLength(WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS);
  });

  // The bound is a throughput governor, not a lossy one: a burst drains over
  // several frames with nothing lost.
  test("a multi-frame burst is delivered in order with nothing lost", () => {
    const burst = "abcdefghij".repeat(
      Math.ceil(WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS / 4),
    );
    let state = appendTerminalOutput(EMPTY_BUFFER, burst);
    let delivered = "";

    while (state.pending !== "") {
      const take = takeTerminalOutputFrame(state);
      delivered += take.data;
      state = take.rest;
    }

    expect(delivered).toBe(burst);
  });

  // A split pair is an invalid UTF-8 WebSocket payload and a pair of U+FFFD in
  // xterm; escape sequences split across frames are fine and deliberately are.
  test("a take never ends on an unpaired high surrogate", () => {
    const take = takeTerminalOutputFrame({
      pending: `${"x".repeat(WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS - 1)}🎉x`,
      droppedChars: 0,
    });

    expect(take.data).toHaveLength(
      WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS - 1,
    );
    expect(take.rest.pending.startsWith("🎉")).toBe(true);
  });

  test("a pair that fits whole is not split", () => {
    const take = takeTerminalOutputFrame({ pending: "🎉", droppedChars: 0 });

    expect(take.data).toBe("🎉");
    expect(take.rest.pending).toBe("");
  });

  test("droppedChars is reported once and cleared by the take that reported it", () => {
    const take = takeTerminalOutputFrame({ pending: "tail", droppedChars: 7 });

    expect(take.droppedChars).toBe(7);
    expect(take.rest.droppedChars).toBe(0);
  });
});
