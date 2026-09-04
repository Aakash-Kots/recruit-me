import { describe, expect, test } from "vitest";
import { stackCommentOffsets } from "@/lib/helpers/resume-revision/stack-comment-offsets";
import type { ResumeCommentMeasurement } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GAP = 10;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function measurement(
  suggestionId: string,
  anchorTop: number | null,
  height = 50,
): ResumeCommentMeasurement {
  return { suggestionId, anchorTop, height };
}

function stack(
  measurements: ResumeCommentMeasurement[],
  focusedSuggestionId: string | null = null,
): Record<string, number> {
  return Object.fromEntries(
    stackCommentOffsets({ measurements, focusedSuggestionId, gap: GAP }).map(
      (placement) => [placement.suggestionId, placement.top],
    ),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("stackCommentOffsets", () => {
  test("cards with room between them sit exactly at their anchors", () => {
    expect(stack([measurement("a", 0), measurement("b", 200)])).toEqual({
      a: 0,
      b: 200,
    });
  });

  test("a colliding card is pushed below the one above it plus the gap", () => {
    expect(stack([measurement("a", 0), measurement("b", 20)])).toEqual({
      a: 0,
      b: 60,
    });
  });

  test("cards are returned in anchor order regardless of input order", () => {
    expect(
      stackCommentOffsets({
        measurements: [measurement("late", 300), measurement("early", 0)],
        focusedSuggestionId: null,
        gap: GAP,
      }).map((placement) => placement.suggestionId),
    ).toEqual(["early", "late"]);
  });

  // Two marks on the same line would otherwise order by however the DOM was
  // walked, so the placement would flicker between renders.
  test("cards sharing an anchor are ordered by id for stability", () => {
    expect(
      stackCommentOffsets({
        measurements: [measurement("b", 100), measurement("a", 100)],
        focusedSuggestionId: null,
        gap: GAP,
      }).map((placement) => placement.suggestionId),
    ).toEqual(["a", "b"]);
  });

  test("a comment with nowhere to point stacks at the top", () => {
    expect(stack([measurement("whole", null), measurement("a", 200)])).toEqual({
      whole: 0,
      a: 200,
    });
  });

  test("focusing a card snaps it to its own anchor and lifts the ones above", () => {
    expect(stack([measurement("a", 100), measurement("b", 110)], "b")).toEqual({
      a: 50,
      b: 110,
    });
  });

  test("cards below the focused one still clear it", () => {
    const placements = stack(
      [measurement("a", 100), measurement("b", 110), measurement("c", 120)],
      "b",
    );
    expect(placements.b).toBe(110);
    expect(placements.c).toBeGreaterThanOrEqual(110 + 50 + GAP);
  });

  test("no card is ever placed above the top of the gutter", () => {
    const placements = stack([measurement("a", 0), measurement("b", 5)], "b");
    expect(placements.a).toBe(0);
  });

  test("nothing to place produces nothing", () => {
    expect(
      stackCommentOffsets({
        measurements: [],
        focusedSuggestionId: "a",
        gap: GAP,
      }),
    ).toEqual([]);
  });
});
