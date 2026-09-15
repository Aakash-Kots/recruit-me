import { describe, expect, test } from "vitest";
import { ScoreBreakdownTerm } from "@/lib/enums/search";
import { buildScoreBarSegments } from "@/lib/helpers/search/build-score-bar-segments";
import type { ScoreBreakdown } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildBreakdown(overrides: Partial<ScoreBreakdown>): ScoreBreakdown {
  return {
    relevance: 0,
    evidence: 0,
    recency: 0,
    depth: 0,
    contradictionPenalty: 0,
    ...overrides,
  };
}

function totalShare(breakdown: ScoreBreakdown): number {
  return buildScoreBarSegments(breakdown).reduce(
    (sum, segment) => sum + segment.share,
    0,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildScoreBarSegments", () => {
  test("positive terms fill a track of 1, with the rest left unfilled", () => {
    const segments = buildScoreBarSegments(
      buildBreakdown({ relevance: 0.4, evidence: 0.3, recency: 0.1, depth: 0.1 }),
    );

    expect(segments.map((segment) => segment.term)).toEqual([
      ScoreBreakdownTerm.Relevance,
      ScoreBreakdownTerm.Evidence,
      ScoreBreakdownTerm.Recency,
      ScoreBreakdownTerm.Depth,
      null,
    ]);
    expect(segments[0]?.share).toBeCloseTo(0.4);
    expect(segments.at(-1)?.share).toBeCloseTo(0.1);
  });

  test("the contradiction penalty is a segment of its absolute size", () => {
    const segments = buildScoreBarSegments(
      buildBreakdown({ relevance: 0.5, contradictionPenalty: -0.2 }),
    );

    expect(
      segments.find(
        (segment) => segment.term === ScoreBreakdownTerm.ContradictionPenalty,
      )?.share,
    ).toBeCloseTo(0.2);
    expect(totalShare(buildBreakdown({ relevance: 0.5, contradictionPenalty: -0.2 }))).toBeCloseTo(1);
  });

  test("terms that sum past 1 are scaled down to fit the bar", () => {
    const breakdown = buildBreakdown({ relevance: 0.9, evidence: 0.6 });
    const segments = buildScoreBarSegments(breakdown);

    expect(segments.some((segment) => segment.term === null)).toBe(false);
    expect(segments[0]?.share).toBeCloseTo(0.6);
    expect(totalShare(breakdown)).toBeCloseTo(1);
  });

  test("an all-zero breakdown is one empty track", () => {
    expect(buildScoreBarSegments(buildBreakdown({}))).toEqual([
      { term: null, share: 1 },
    ]);
  });
});
