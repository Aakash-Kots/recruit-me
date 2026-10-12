import { describe, expect, test } from "vitest";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import {
  CohortUnrankedReason,
  RankingConfidence,
  RankingTier,
  RankingWeightPreset,
} from "@/lib/enums/ranking";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import {
  describeCohortRank,
  rankRoleAssessmentCohort,
} from "@/lib/helpers/ranking/rank-role-assessment-cohort";
import type {
  CohortCandidateInput,
  RankedCohort,
  RankedCohortCandidate,
  RankedCohortResult,
} from "@/lib/types/ranking";
import {
  buildCohortCandidate,
  buildCompletedRun,
  buildSteering,
  type CohortCandidateOverrides,
} from "./_build-cohort-candidate";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function codeOnly(
  id: string,
  level: number,
  issueSeverities: CodeEvalIssueSeverity[] | null = [],
): CohortCandidateInput {
  return buildCohortCandidate({
    id,
    pinnedEvals: [AssessmentEval.Code],
    runs: [buildCompletedRun(AssessmentEval.Code)],
    code: { level, issueSeverities },
  });
}

function steeringOnly(
  id: string,
  weightedScore: number,
  overrides: Partial<CohortCandidateOverrides> = {},
): CohortCandidateInput {
  return buildCohortCandidate({
    id,
    pinnedEvals: [AssessmentEval.Steering],
    runs: [buildCompletedRun(AssessmentEval.Steering)],
    steering: buildSteering(weightedScore),
    ...overrides,
  });
}

/** Steering-only candidates spaced evenly, so their composites are 100/(count-1) apart. */
function spacedCohort(count: number): CohortCandidateInput[] {
  return Array.from({ length: count }, (_, index) =>
    steeringOnly(String(index).padStart(2, "0"), index / 100),
  );
}

function rank(
  candidates: readonly CohortCandidateInput[],
  preset = RankingWeightPreset.Balanced,
): RankedCohort {
  return rankRoleAssessmentCohort({ candidates: [...candidates], preset });
}

function expectRanked(cohort: RankedCohort): RankedCohortResult {
  if (!cohort.isRanked) throw new Error("Expected a ranked cohort");
  return cohort;
}

function byId(cohort: RankedCohortResult, id: string): RankedCohortCandidate {
  const found = cohort.candidates.find(
    (candidate) => candidate.assessmentId === `assessment-${id}`,
  );
  if (found === undefined) throw new Error(`No ranked candidate ${id}`);
  return found;
}

function percentileOf(
  candidate: RankedCohortCandidate,
  entry: AssessmentEval,
): number | undefined {
  return candidate.percentiles.find((item) => item.eval === entry)?.percentile;
}

function idsAtRank(cohort: RankedCohortResult, rankValue: number): string[] {
  return cohort.candidates
    .filter((candidate) => candidate.rank === rankValue)
    .map((candidate) => candidate.assessmentId.replace("assessment-", ""));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rankRoleAssessmentCohort", () => {
  describe("percentiles", () => {
    test("best is 100, worst 0, equal scores share the average", () => {
      const cohort = expectRanked(
        rank([
          codeOnly("a", 4),
          codeOnly("b", 4),
          codeOnly("c", 2),
          codeOnly("d", 2),
          codeOnly("e", 1),
        ]),
      );
      expect(percentileOf(byId(cohort, "a"), AssessmentEval.Code)).toBe(87.5);
      expect(percentileOf(byId(cohort, "b"), AssessmentEval.Code)).toBe(87.5);
      expect(percentileOf(byId(cohort, "c"), AssessmentEval.Code)).toBe(37.5);
      expect(percentileOf(byId(cohort, "e"), AssessmentEval.Code)).toBe(0);
    });

    test("Code orders by level, then weighted issues; null issues take the level median", () => {
      const cohort = expectRanked(
        rank([
          codeOnly("clean", 3, []),
          codeOnly("low", 3, [CodeEvalIssueSeverity.Low]),
          codeOnly("unknown", 3, null),
          codeOnly("mediums", 3, [
            CodeEvalIssueSeverity.Medium,
            CodeEvalIssueSeverity.Medium,
          ]),
          codeOnly("high", 3, [CodeEvalIssueSeverity.High]),
          codeOnly("top", 4, [CodeEvalIssueSeverity.High]),
        ]),
      );
      const order = ["top", "clean", "low", "unknown", "mediums", "high"];
      expect(
        order.map((id) => percentileOf(byId(cohort, id), AssessmentEval.Code)),
      ).toEqual([100, 80, 60, 40, 20, 0]);
    });

    test("Steering averages only the dimensions with a level", () => {
      const partial = buildSteering(0.9);
      const cohort = expectRanked(
        rank([
          steeringOnly("partial", 0, {
            steering: {
              ...partial,
              dimensions: partial.dimensions.map((dimension, index) =>
                index === 1
                  ? { ...dimension, level: null, weightedScore: 0.1 }
                  : dimension,
              ),
            },
          }),
          steeringOnly("full", 0.9),
          steeringOnly("c", 0.5),
          steeringOnly("d", 0.4),
          steeringOnly("e", 0.3),
        ]),
      );
      expect(
        percentileOf(byId(cohort, "partial"), AssessmentEval.Steering),
      ).toBe(percentileOf(byId(cohort, "full"), AssessmentEval.Steering));
    });
  });

  describe("composite", () => {
    test("a missing eval is dropped and the rest renormalised", () => {
      const both = (id: string, level: number, score: number) =>
        buildCohortCandidate({
          id,
          code: { level, issueSeverities: [] },
          steering: buildSteering(score),
        });
      const cohort = expectRanked(
        rank([
          both("a", 5, 0.9),
          both("b", 4, 0.8),
          both("c", 3, 0.7),
          both("d", 2, 0.6),
          both("e", 1, 0.5),
          buildCohortCandidate({
            id: "no-steering",
            runs: [
              buildCompletedRun(AssessmentEval.Code),
              buildCompletedRun(AssessmentEval.Steering, {
                status: AssessmentEvalRunStatus.NotAssessable,
              }),
            ],
            code: { level: 5, issueSeverities: [] },
          }),
        ]),
      );
      const noSteering = byId(cohort, "no-steering");
      expect(cohort.rankedOn).toEqual([
        AssessmentEval.Code,
        AssessmentEval.Steering,
      ]);
      expect(noSteering.percentiles.map((item) => item.eval)).toEqual([
        AssessmentEval.Code,
      ]);
      expect(noSteering.composite).toBe(
        percentileOf(noSteering, AssessmentEval.Code),
      );
      expect(noSteering.unknownShare).toBe(0.5);
      expect(noSteering.confidence).toBe(RankingConfidence.Low);
      expect(byId(cohort, "a").confidence).toBe(RankingConfidence.High);
    });

    test("an eval scored on fewer than five candidates drops out for everyone", () => {
      const cohort = expectRanked(
        rank([
          ...[5, 4, 3, 2, 1].map((level, index) =>
            buildCohortCandidate({
              id: `c${index}`,
              code: { level, issueSeverities: [] },
              steering: index < 4 ? buildSteering(0.5) : null,
            }),
          ),
        ]),
      );
      expect(cohort.rankedOn).toEqual([AssessmentEval.Code]);
      expect(
        cohort.candidates.every(
          (candidate) => candidate.percentiles.length === 1,
        ),
      ).toBe(true);
    });

    test("Senior orders a crafted cohort differently from Balanced", () => {
      const candidate = (id: string, level: number, score: number) =>
        buildCohortCandidate({
          id,
          code: { level, issueSeverities: [] },
          steering: buildSteering(score),
        });
      const candidates = [
        candidate("a", 5, 0.5),
        candidate("b", 1, 0.9),
        candidate("c", 4, 0.6),
        candidate("d", 3, 0.8),
        candidate("e", 2, 0.7),
      ];
      const balanced = expectRanked(rank(candidates));
      const senior = expectRanked(
        rank(candidates, RankingWeightPreset.SeniorOwnership),
      );
      expect(idsAtRank(balanced, 1)).toEqual(["d"]);
      expect(idsAtRank(senior, 1)).toEqual(["a", "d", "c"]);
      expect(byId(senior, "a").composite).toBe(60);
      expect(byId(balanced, "a").composite).toBe(50);
    });
  });

  describe("who ranks", () => {
    test("fewer than five rankable candidates is not ranked", () => {
      const cohort = rank([
        ...spacedCohort(4),
        buildCohortCandidate({ id: "empty" }),
      ]);
      expect(cohort.isRanked).toBe(false);
      if (cohort.isRanked) return;
      expect(cohort.scoredCount).toBe(4);
      expect(cohort.unranked).toEqual([
        {
          assessmentId: "assessment-empty",
          roleCandidateId: "candidate-empty",
          reason: CohortUnrankedReason.NoEvalResult,
        },
      ]);
    });

    test("running evals, missing run rows and no result each leave the ranking", () => {
      const cohort = expectRanked(
        rank([
          ...spacedCohort(5),
          steeringOnly("running", 0.9, {
            runs: [
              buildCompletedRun(AssessmentEval.Steering),
              buildCompletedRun(AssessmentEval.Code, {
                status: AssessmentEvalRunStatus.Running,
              }),
            ],
          }),
          steeringOnly("no-rows", 0.9, { runs: [] }),
          buildCohortCandidate({
            id: "failed",
            runs: [
              buildCompletedRun(AssessmentEval.Code, {
                status: AssessmentEvalRunStatus.Failed,
              }),
            ],
          }),
        ]),
      );
      expect(cohort.candidates).toHaveLength(5);
      expect(
        cohort.unranked.map((entry) => [entry.assessmentId, entry.reason]),
      ).toEqual([
        ["assessment-running", CohortUnrankedReason.EvalsRunning],
        ["assessment-no-rows", CohortUnrankedReason.EvalsRunning],
        ["assessment-failed", CohortUnrankedReason.NoEvalResult],
      ]);
    });
  });

  describe("ties", () => {
    test("within the noise band tie, and groups don't chain", () => {
      const cohort = expectRanked(rank(spacedCohort(21)));
      expect(idsAtRank(cohort, 1)).toEqual(["20", "19"]);
      expect(idsAtRank(cohort, 3)).toEqual(["18", "17"]);
      expect(byId(cohort, "20").isTied).toBe(true);
      expect(byId(cohort, "00").isTied).toBe(false);
      expect(byId(cohort, "00").rank).toBe(21);
    });

    test("more than the band apart don't tie", () => {
      const cohort = expectRanked(rank(spacedCohort(20)));
      expect(cohort.candidates.every((candidate) => !candidate.isTied)).toBe(
        true,
      );
    });

    test("a high unknown share widens the tie distance", () => {
      const candidates = spacedCohort(20).map((candidate, index) =>
        index === 19 && candidate.steering !== null
          ? {
              ...candidate,
              steering: {
                ...candidate.steering,
                dimensions: candidate.steering.dimensions.map((dimension) => ({
                  ...dimension,
                  unknown: dimension.counted,
                })),
              },
            }
          : candidate,
      );
      const cohort = expectRanked(rank(candidates));
      expect(byId(cohort, "19").unknownShare).toBe(0.5);
      expect(idsAtRank(cohort, 1)).toEqual(["19", "18"]);
      expect(byId(cohort, "17").rank).toBe(3);
    });

    test("a tie group takes its leader's tier, and the next rank skips", () => {
      const cohort = expectRanked(rank(spacedCohort(21)));
      // Positions 11 and 12 share rank 11: 10/21 above is Strong, 11/21 would be Mixed.
      expect(idsAtRank(cohort, 11)).toEqual(["10", "09"]);
      expect(byId(cohort, "09").tier).toBe(RankingTier.Strong);
      expect(byId(cohort, "08").rank).toBe(13);
      expect(byId(cohort, "08").tier).toBe(RankingTier.Mixed);
    });
  });

  describe("tiers", () => {
    test("eight candidates split 2 / 2 / 3 / 1", () => {
      const cohort = expectRanked(rank(spacedCohort(8)));
      expect(cohort.candidates.map((candidate) => candidate.tier)).toEqual([
        RankingTier.Top,
        RankingTier.Top,
        RankingTier.Strong,
        RankingTier.Strong,
        RankingTier.Mixed,
        RankingTier.Mixed,
        RankingTier.Mixed,
        RankingTier.Weak,
      ]);
    });

    test("twenty candidates split 3 / 7 / 6 / 4", () => {
      const cohort = expectRanked(rank(spacedCohort(20)));
      const counts = Object.values(RankingTier).map(
        (tier) =>
          cohort.candidates.filter((candidate) => candidate.tier === tier)
            .length,
      );
      expect(counts).toEqual([3, 7, 6, 4]);
    });
  });

  describe("efficiency tie-break", () => {
    const withSpend = (
      candidate: CohortCandidateInput,
      aiSpentNanoUsd: number,
    ): CohortCandidateInput => ({
      ...candidate,
      efficiency: {
        ...candidate.efficiency,
        aiKeyProviders: [AiKeyProvider.Anthropic],
        aiSpentNanoUsd,
      },
    });

    test("orders within a group but never across one", () => {
      const candidates = spacedCohort(21).map((candidate, index) => {
        if (index === 20) return withSpend(candidate, 9_000_000_000);
        if (index === 19) return withSpend(candidate, 2_000_000_000);
        if (index === 18) return withSpend(candidate, 1_000_000_000);
        return candidate;
      });
      const cohort = expectRanked(rank(candidates));
      expect(
        cohort.candidates
          .slice(0, 3)
          .map((candidate) =>
            candidate.assessmentId.replace("assessment-", ""),
          ),
      ).toEqual(["19", "20", "18"]);
      expect(byId(cohort, "19").rank).toBe(1);
      expect(byId(cohort, "18").rank).toBe(3);
    });

    test("a candidate with no known figure sorts last in their group", () => {
      const candidates = spacedCohort(21).map((candidate, index) =>
        index === 19 ? withSpend(candidate, 9_000_000_000) : candidate,
      );
      const cohort = expectRanked(rank(candidates));
      expect(idsAtRank(cohort, 1)).toEqual(["19", "20"]);
    });
  });

  describe("version marks", () => {
    test("stale and upstream-changed runs are marked and still ranked", () => {
      const candidates = spacedCohort(5).map((candidate, index) =>
        index === 0
          ? {
              ...candidate,
              runs: [
                buildCompletedRun(AssessmentEval.Steering, {
                  isPromptStale: true,
                }),
              ],
            }
          : index === 1
            ? {
                ...candidate,
                runs: [
                  buildCompletedRun(AssessmentEval.Steering, {
                    isUpstreamChanged: true,
                  }),
                ],
              }
            : candidate,
      );
      const cohort = expectRanked(rank(candidates));
      expect(byId(cohort, "00").staleEvals).toEqual([AssessmentEval.Steering]);
      expect(byId(cohort, "01").staleEvals).toEqual([AssessmentEval.Steering]);
      expect(byId(cohort, "02").staleEvals).toEqual([]);
    });
  });

  test("criteria health reads the ranked candidates", () => {
    const candidates = spacedCohort(5).map((candidate) => ({
      ...candidate,
      criterionVerdicts: [
        { text: "Handles retries", verdict: CriterionVerdict.Missed },
      ],
    }));
    const cohort = expectRanked(rank(candidates));
    expect(cohort.criteriaHealth.map((flag) => flag.text)).toEqual([
      "Handles retries",
    ]);
  });
});

describe("describeCohortRank", () => {
  test.each([
    [1, false, "1st"],
    [2, false, "2nd"],
    [3, true, "joint 3rd"],
    [11, false, "11th"],
    [22, false, "22nd"],
  ])("rank %i tied %s reads %s", (position, isTied, expected) => {
    const [leader] = expectRanked(rank(spacedCohort(5))).candidates;
    if (leader === undefined) throw new Error("expected a ranked candidate");
    expect(describeCohortRank({ ...leader, rank: position, isTied })).toBe(
      expected,
    );
  });
});
