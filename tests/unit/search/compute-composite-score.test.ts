import { describe, expect, test } from "vitest";
import {
  SEARCH_CONTRADICTION_PENALTY_CAP,
  SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP,
  SEARCH_DEPTH_TARGET_QUARTERS,
  SEARCH_EVIDENCE_SATURATION_CLAIMS,
  SEARCH_RECENCY_HALF_LIFE_DAYS,
  SEARCH_WEIGHT_DEPTH,
  SEARCH_WEIGHT_EVIDENCE,
  SEARCH_WEIGHT_RECENCY,
  SEARCH_WEIGHT_RELEVANCE,
} from "@/lib/constants/search";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { computeCompositeScore } from "@/lib/helpers/search/compute-composite-score";
import type {
  CandidateActivityWindow,
  CompositeScoreInput,
  ScoreBreakdown,
  SearchClaimVerdict,
} from "@/lib/types/search";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VerdictOverrides = {
  id: string;
  verdict: ClaimVerdict;
  confidence?: number;
};

type ActivityOverrides = {
  githubRepositoryId: string;
  windowKey: string;
  occurredAt: Date;
  languages?: string[];
};

type ScoreOverrides = {
  rerankScore?: number;
  relevantVerdicts?: SearchClaimVerdict[];
  activity?: CandidateActivityWindow[];
  languages?: string[];
  now?: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-01-01T00:00:00.000Z");

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildVerdict(overrides: VerdictOverrides): SearchClaimVerdict {
  return {
    profileClaimId: overrides.id,
    candidateProfileId: "candidate-1",
    claimType: ClaimType.Technology,
    statement: "Wrote Go in production",
    subject: "Go",
    normalizedSubject: "go",
    verdict: overrides.verdict,
    confidence: overrides.confidence ?? 1,
    rationale: "Because the commits say so.",
    adjudicatedAt: NOW,
    citedRepositoryIds: [],
    citedCommitIds: [],
  };
}

function buildActivity(overrides: ActivityOverrides): CandidateActivityWindow {
  return {
    candidateProfileId: "candidate-1",
    githubRepositoryId: overrides.githubRepositoryId,
    windowKey: overrides.windowKey,
    occurredAt: overrides.occurredAt,
    languages: overrides.languages ?? ["go"],
  };
}

function buildInput(overrides: ScoreOverrides = {}): CompositeScoreInput {
  return {
    rerankScore: overrides.rerankScore ?? 0.8,
    relevantVerdicts: overrides.relevantVerdicts ?? [],
    activity: overrides.activity ?? [],
    languages: overrides.languages ?? [],
    now: overrides.now ?? NOW,
  };
}

function daysBefore(days: number): Date {
  return new Date(NOW.getTime() - days * MILLISECONDS_PER_DAY);
}

function sumBreakdown(breakdown: ScoreBreakdown): number {
  return (
    breakdown.relevance +
    breakdown.evidence +
    breakdown.recency +
    breakdown.depth +
    breakdown.contradictionPenalty
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeCompositeScore", () => {
  // The cheapest guard against tuning drift: weights that stop summing to one
  // silently rescale every score without changing any ordering, so nothing
  // else in this file would notice.
  test("the weights sum to one", () => {
    expect(
      SEARCH_WEIGHT_RELEVANCE +
        SEARCH_WEIGHT_EVIDENCE +
        SEARCH_WEIGHT_RECENCY +
        SEARCH_WEIGHT_DEPTH,
    ).toBeCloseTo(1, 10);
  });

  // THE FAIRNESS REGRESSION TEST. Most professional work is private, so a claim
  // we could not check must leave a candidate unranked on the evidence
  // dimension rather than downranked. Never delete this.
  test("an unsupported claim scores exactly the same as having no claims at all", () => {
    const unsupported = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Unsupported }),
        ],
      }),
    );
    const silent = computeCompositeScore(buildInput({ relevantVerdicts: [] }));

    expect(unsupported.scoreBreakdown.evidence).toBeCloseTo(
      silent.scoreBreakdown.evidence,
      10,
    );
    expect(unsupported.finalScore).toBeCloseTo(silent.finalScore, 10);
  });

  // The corollary the doc's literal "divide by relevant claim count" would have
  // broken: an unsupported claim must not dilute a corroborated one either.
  test("an unsupported claim does not dilute a corroborated one", () => {
    const alone = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated }),
        ],
      }),
    );
    const alongside = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated }),
          buildVerdict({ id: "b", verdict: ClaimVerdict.Unsupported }),
        ],
      }),
    );

    expect(alongside.finalScore).toBeCloseTo(alone.finalScore, 10);
  });

  test("corroborated evidence outranks an equally relevant candidate with none", () => {
    const corroborated = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated }),
        ],
      }),
    );
    const none = computeCompositeScore(buildInput());

    expect(corroborated.finalScore).toBeGreaterThan(none.finalScore);
  });

  test("the evidence term saturates rather than growing without bound", () => {
    const saturating = Array.from(
      { length: SEARCH_EVIDENCE_SATURATION_CLAIMS * 2 },
      (_, index) =>
        buildVerdict({ id: `claim-${index}`, verdict: ClaimVerdict.Corroborated }),
    );

    const { scoreBreakdown } = computeCompositeScore(
      buildInput({ relevantVerdicts: saturating }),
    );

    expect(scoreBreakdown.evidence).toBeCloseTo(SEARCH_WEIGHT_EVIDENCE, 10);
  });

  test("confidence scales the contribution a verdict makes", () => {
    const certain = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated, confidence: 1 }),
        ],
      }),
    );
    const hesitant = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated, confidence: 0.5 }),
        ],
      }),
    );

    expect(hesitant.scoreBreakdown.evidence).toBeCloseTo(
      certain.scoreBreakdown.evidence / 2,
      10,
    );
  });

  // A false contradiction costs a real person a real job, so the penalty is
  // capped: it reorders a candidate, it never removes them.
  test("contradictions lower a rank but cannot bury an excellent candidate", () => {
    const clean = computeCompositeScore(buildInput({ rerankScore: 1 }));
    const contradicted = computeCompositeScore(
      buildInput({
        rerankScore: 1,
        relevantVerdicts: Array.from({ length: 10 }, (_, index) =>
          buildVerdict({ id: `claim-${index}`, verdict: ClaimVerdict.Contradicted }),
        ),
      }),
    );

    expect(contradicted.finalScore).toBeLessThan(clean.finalScore);
    expect(clean.finalScore - contradicted.finalScore).toBeCloseTo(
      SEARCH_CONTRADICTION_PENALTY_CAP,
      10,
    );
    expect(contradicted.finalScore).toBeGreaterThan(0);
    // The penalty caps; the attribution does not. A reviewer has to see every
    // claim that fed it, or the cap hides the one that was wrong.
    expect(contradicted.contradictedClaimIds).toHaveLength(10);
  });

  // A penalty nobody can attribute cannot be reviewed for a false positive, and
  // a false contradiction can cost someone a job without ever being looked at.
  test("only contradicted verdicts are named, in verdict order", () => {
    const { contradictedClaimIds } = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated }),
          buildVerdict({ id: "b", verdict: ClaimVerdict.Contradicted }),
          buildVerdict({ id: "c", verdict: ClaimVerdict.Unsupported }),
          buildVerdict({ id: "d", verdict: ClaimVerdict.Contradicted }),
        ],
      }),
    );

    expect(contradictedClaimIds).toEqual(["b", "d"]);
  });

  test("a candidate with nothing contradicted names no claims", () => {
    const { contradictedClaimIds, scoreBreakdown } = computeCompositeScore(
      buildInput({
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Unsupported }),
        ],
      }),
    );

    expect(contradictedClaimIds).toEqual([]);
    expect(scoreBreakdown.contradictionPenalty).toBeCloseTo(0, 10);
  });

  test("the breakdown sums to the score it explains", () => {
    const { finalScore, scoreBreakdown } = computeCompositeScore(
      buildInput({
        rerankScore: 0.7,
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Corroborated }),
          buildVerdict({ id: "b", verdict: ClaimVerdict.Contradicted }),
        ],
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2025-Q3",
            occurredAt: daysBefore(30),
          }),
        ],
      }),
    );

    expect(sumBreakdown(scoreBreakdown)).toBeCloseTo(finalScore, 10);
  });

  // The one case where the identity above cannot hold: a score is never
  // negative, so a penalty larger than everything else truncates.
  test("a score is clamped at zero, and the breakdown then exceeds it", () => {
    const { finalScore, scoreBreakdown } = computeCompositeScore(
      buildInput({
        rerankScore: 0,
        relevantVerdicts: [
          buildVerdict({ id: "a", verdict: ClaimVerdict.Contradicted }),
        ],
      }),
    );

    expect(finalScore).toBe(0);
    expect(sumBreakdown(scoreBreakdown)).toBeLessThan(0);
  });

  test("work from six years ago ranks below the same work done this year", () => {
    const current = computeCompositeScore(
      buildInput({
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2025-Q4",
            occurredAt: daysBefore(30),
          }),
        ],
      }),
    );
    const stale = computeCompositeScore(
      buildInput({
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2019-Q4",
            occurredAt: daysBefore(365 * 6),
          }),
        ],
      }),
    );

    expect(stale.finalScore).toBeLessThan(current.finalScore);
  });

  test("recency halves at the half-life", () => {
    const { scoreBreakdown } = computeCompositeScore(
      buildInput({
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2024-Q1",
            occurredAt: daysBefore(SEARCH_RECENCY_HALF_LIFE_DAYS),
          }),
        ],
      }),
    );

    expect(scoreBreakdown.recency).toBeCloseTo(SEARCH_WEIGHT_RECENCY / 2, 10);
  });

  // Git author dates come from the committer's machine, so this is reachable
  // without anything being wrong with us.
  test("a future-dated commit cannot score above a present one", () => {
    const { scoreBreakdown } = computeCompositeScore(
      buildInput({
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2027-Q1",
            occurredAt: daysBefore(-400),
          }),
        ],
      }),
    );

    expect(scoreBreakdown.recency).toBeCloseTo(SEARCH_WEIGHT_RECENCY, 10);
  });

  // The term that absorbs the per-repository commit cap: one enormous
  // repository must not be able to stand in for a career.
  test("a single megarepo saturates the depth term", () => {
    const megarepo = Array.from({ length: 20 }, (_, index) =>
      buildActivity({
        githubRepositoryId: "repo-1",
        windowKey: `quarter-${index}`,
        occurredAt: daysBefore(30),
      }),
    );

    const { scoreBreakdown } = computeCompositeScore(
      buildInput({ activity: megarepo }),
    );

    expect(scoreBreakdown.depth).toBeCloseTo(
      (SEARCH_WEIGHT_DEPTH * SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP) /
        SEARCH_DEPTH_TARGET_QUARTERS,
      10,
    );
  });

  test("breadth across repositories reaches the depth ceiling", () => {
    const spread = Array.from({ length: SEARCH_DEPTH_TARGET_QUARTERS }, (_, index) =>
      buildActivity({
        githubRepositoryId: `repo-${index}`,
        windowKey: `quarter-${index}`,
        occurredAt: daysBefore(30),
      }),
    );

    const { scoreBreakdown } = computeCompositeScore(
      buildInput({ activity: spread }),
    );

    expect(scoreBreakdown.depth).toBeCloseTo(SEARCH_WEIGHT_DEPTH, 10);
  });

  test("the same quarter twice is one quarter of depth", () => {
    const duplicated = [
      buildActivity({
        githubRepositoryId: "repo-1",
        windowKey: "2025-Q1",
        occurredAt: daysBefore(30),
      }),
      buildActivity({
        githubRepositoryId: "repo-1",
        windowKey: "2025-Q1",
        occurredAt: daysBefore(30),
      }),
    ];

    const { scoreBreakdown } = computeCompositeScore(
      buildInput({ activity: duplicated }),
    );

    expect(scoreBreakdown.depth).toBeCloseTo(
      SEARCH_WEIGHT_DEPTH / SEARCH_DEPTH_TARGET_QUARTERS,
      10,
    );
  });

  // Otherwise a prolific JavaScript developer reads as "recent" for a Rust query
  // purely because they commit a lot of JavaScript.
  test("activity in another language counts for neither recency nor depth", () => {
    const { scoreBreakdown } = computeCompositeScore(
      buildInput({
        languages: ["rust"],
        activity: [
          buildActivity({
            githubRepositoryId: "repo-1",
            windowKey: "2025-Q4",
            occurredAt: daysBefore(1),
            languages: ["typescript"],
          }),
        ],
      }),
    );

    expect(scoreBreakdown.recency).toBe(0);
    expect(scoreBreakdown.depth).toBe(0);
  });

  test("a candidate with no signals at all still scores a finite number", () => {
    const { finalScore, scoreBreakdown } = computeCompositeScore(
      buildInput({ rerankScore: 0 }),
    );

    expect(finalScore).toBe(0);
    expect(Number.isFinite(sumBreakdown(scoreBreakdown))).toBe(true);
  });

  test("a relevance score outside zero to one is clamped rather than trusted", () => {
    expect(
      computeCompositeScore(buildInput({ rerankScore: 4 })).scoreBreakdown
        .relevance,
    ).toBeCloseTo(SEARCH_WEIGHT_RELEVANCE, 10);
    expect(
      computeCompositeScore(buildInput({ rerankScore: -2 })).scoreBreakdown
        .relevance,
    ).toBe(0);
  });
});
