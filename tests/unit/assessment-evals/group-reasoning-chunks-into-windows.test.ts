import { describe, expect, test } from "vitest";
import { groupReasoningChunksIntoWindows } from "@/lib/helpers/assessment-evals/group-reasoning-chunks-into-windows";
import type { ReasoningSliceChunk } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A chunk of `lineCount` lines keyed `E:<prefix><n>`, each padded to about `lineChars`. */
function chunkOf(prefix: string, lineCount: number, lineChars = 20): ReasoningSliceChunk {
  const keys = Array.from({ length: lineCount }, (_unused, index) => `E:${prefix}${index}`);
  const lines = keys.map((key) => `[${key}] ${"x".repeat(Math.max(lineChars - key.length - 3, 1))}`);
  return { key: keys[0] ?? "", text: lines.join("\n") };
}

/** Every line across a group's windows, in order. */
function linesOf(windows: readonly { text: string }[]): string[] {
  return windows.flatMap((window) => window.text.split("\n"));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groupReasoningChunksIntoWindows", () => {
  test("packs whole chunks together and keeps every line in order", () => {
    const chunks = [chunkOf("a", 3), chunkOf("b", 3), chunkOf("c", 3)];

    const { windows, omittedWindowCount } = groupReasoningChunksIntoWindows({
      chunks,
      windowMaxChars: 130,
      maxWindows: 10,
    });

    expect(windows.map((window) => window.key)).toEqual(["E:a0", "E:c0"]);
    expect(linesOf(windows)).toEqual(chunks.flatMap((chunk) => chunk.text.split("\n")));
    expect(windows[0]?.shownKeys).toEqual(
      new Set(["E:a0", "E:a1", "E:a2", "E:b0", "E:b1", "E:b2"]),
    );
    expect(windows.every((window) => !window.continuesTurn)).toBe(true);
    expect(omittedWindowCount).toBe(0);
  });

  test("splits a chunk too long for one window at line breaks, marking the continuation", () => {
    const chunk = chunkOf("a", 10);

    const { windows } = groupReasoningChunksIntoWindows({
      chunks: [chunk],
      windowMaxChars: 70,
      maxWindows: 10,
    });

    expect(windows.length).toBeGreaterThan(1);
    expect(windows.every((window) => window.text.length <= 70)).toBe(true);
    expect(windows[0]?.continuesTurn).toBe(false);
    expect(windows.slice(1).every((window) => window.continuesTurn)).toBe(true);
    expect(linesOf(windows)).toEqual(chunk.text.split("\n"));
  });

  test("past the window cap, keeps the head and the tail and counts the middle", () => {
    const chunks = ["a", "b", "c", "d", "e"].map((prefix) => chunkOf(prefix, 3));

    const { windows, omittedWindowCount } = groupReasoningChunksIntoWindows({
      chunks,
      windowMaxChars: 70,
      maxWindows: 3,
    });

    expect(windows.map((window) => window.key)).toEqual(["E:a0", "E:b0", "E:e0"]);
    expect(omittedWindowCount).toBe(2);
  });

  test("links each window to the next, and the last to none", () => {
    const { windows } = groupReasoningChunksIntoWindows({
      chunks: [chunkOf("a", 3), chunkOf("b", 3), chunkOf("c", 3)],
      windowMaxChars: 70,
      maxWindows: 10,
    });

    expect(windows.map((window) => window.nextKey)).toEqual([
      ...windows.slice(1).map((window) => window.key),
      null,
    ]);
  });

  test("past the window cap, links the last head window to the first omitted one", () => {
    const chunks = ["a", "b", "c", "d", "e"].map((prefix) => chunkOf(prefix, 3));

    const { windows } = groupReasoningChunksIntoWindows({
      chunks,
      windowMaxChars: 70,
      maxWindows: 3,
    });

    expect(windows.map((window) => window.nextKey)).toEqual(["E:b0", "E:c0", null]);
  });

  test("returns no windows for no chunks", () => {
    expect(
      groupReasoningChunksIntoWindows({ chunks: [], windowMaxChars: 100, maxWindows: 3 }),
    ).toEqual({ windows: [], omittedWindowCount: 0 });
  });
});
