import { describe, expect, test } from "vitest";
import {
  COPILOT_REVEAL_DRAIN_LAG_MS,
  COPILOT_REVEAL_MAX_LAG_MS,
  COPILOT_REVEAL_MIN_CHARS_PER_SECOND,
} from "@/lib/constants/copilot";
import { advanceRevealLength } from "@/lib/helpers/copilot/advance-reveal-length";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("advanceRevealLength", () => {
  test("a small backlog reveals at the floor pace", () => {
    const next = advanceRevealLength({
      revealedLength: 0,
      targetLength: 10,
      elapsedMs: 50,
      isStreaming: true,
    });

    expect(next).toBeCloseTo((COPILOT_REVEAL_MIN_CHARS_PER_SECOND * 50) / 1_000);
  });

  test("a burst drains in proportion to the lag budget rather than at once", () => {
    const next = advanceRevealLength({
      revealedLength: 0,
      targetLength: 600,
      elapsedMs: 16,
      isStreaming: true,
    });

    expect(next).toBeCloseTo((600 * 16) / COPILOT_REVEAL_MAX_LAG_MS);
    expect(next).toBeLessThan(600);
  });

  test("a finished answer drains faster than a live one", () => {
    const live = advanceRevealLength({
      revealedLength: 0,
      targetLength: 600,
      elapsedMs: 16,
      isStreaming: true,
    });
    const finished = advanceRevealLength({
      revealedLength: 0,
      targetLength: 600,
      elapsedMs: 16,
      isStreaming: false,
    });

    expect(finished).toBeCloseTo((600 * 16) / COPILOT_REVEAL_DRAIN_LAG_MS);
    expect(finished).toBeGreaterThan(live);
  });

  test("never overshoots the text that has arrived", () => {
    const next = advanceRevealLength({
      revealedLength: 598,
      targetLength: 600,
      elapsedMs: 5_000,
      isStreaming: true,
    });

    expect(next).toBe(600);
  });

  test("snaps to a target that shrank below what is shown", () => {
    const next = advanceRevealLength({
      revealedLength: 40,
      targetLength: 12,
      elapsedMs: 16,
      isStreaming: false,
    });

    expect(next).toBe(12);
  });
});
