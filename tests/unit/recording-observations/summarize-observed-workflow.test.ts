import { describe, expect, test } from "vitest";
import { RECORDING_OBSERVATION_MIN_DECISIONS } from "@/lib/constants/recording-observations";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservedActivity,
  ObservedDecisionOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { summarizeObservedWorkflow } from "@/lib/helpers/recording-observations/summarize-observed-workflow";
import type {
  StoredObservedDecision,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";
import {
  decision,
  observation,
  step,
  unhookedMoment,
} from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Metrics over observations, every listed window observed and full coverage. */
function summarize(observations: StoredWindowObservation[]) {
  return summarizeObservedWorkflow({
    observations,
    listedWindowCount: observations.length,
    omittedWindowCount: 0,
    coverageRatio: 1,
  });
}

/** One window over 0–600 s holding the given decisions. */
function withDecisions(
  decisions: StoredObservedDecision[],
): StoredWindowObservation[] {
  return [observation({ ordinal: 1, start: 0, end: 600, decisions })];
}

/** `count` approved edit prompts, the first `stamps` of them rubber stamps. */
function approvals(count: number, stamps: number): StoredObservedDecision[] {
  return Array.from({ length: count }, (_, index) =>
    decision({
      key: `O:1.${index + 1}`,
      asked: index * 20,
      answered: index * 20 + 1,
      reviewDepth: index < stamps ? ReviewDepth.None : ReviewDepth.Read,
    }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeObservedWorkflow", () => {
  test("activity shares split the step-covered time and sum to one", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 300,
        steps: [
          step({
            key: "O:1.1",
            start: 0,
            end: 60,
            activity: ObservedActivity.ExploringCode,
          }),
          step({
            key: "O:1.2",
            start: 60,
            end: 90,
            activity: ObservedActivity.ResearchingWeb,
          }),
          step({
            key: "O:1.3",
            start: 90,
            end: 120,
            activity: ObservedActivity.ReadingDocs,
          }),
          step({
            key: "O:1.4",
            start: 120,
            end: 240,
            activity: ObservedActivity.EditingCode,
          }),
        ],
      }),
    ]);

    const total = Object.values(metrics.activityShare).reduce(
      (sum, share) => sum + share,
      0,
    );
    expect(total).toBeCloseTo(1);
    expect(metrics.activityShare[ObservedActivity.EditingCode]).toBeCloseTo(
      0.5,
    );
    expect(metrics.activityShare[ObservedActivity.Idle]).toBe(0);
    expect(metrics.researchShare).toBeCloseTo(0.25);
    expect(metrics.observedMs).toBe(300_000);
  });

  test("with no steps every share is zero rather than NaN", () => {
    const metrics = summarize([
      observation({ ordinal: 1, start: 0, end: 300 }),
    ]);

    expect(
      Object.values(metrics.activityShare).every((share) => share === 0),
    ).toBe(true);
    expect(metrics.researchShare).toBe(0);
    expect(metrics.longestIdleMs).toBe(0);
  });

  test("windows the run listed but never digested are counted", () => {
    const metrics = summarizeObservedWorkflow({
      observations: [observation({ ordinal: 1, start: 0, end: 300 })],
      listedWindowCount: 3,
      omittedWindowCount: 2,
      coverageRatio: 0.9,
    });

    expect(metrics.undigestedWindowCount).toBe(2);
    expect(metrics.omittedWindowCount).toBe(2);
    expect(metrics.coverageRatio).toBe(0.9);
  });

  test("the rubber-stamp rate is withheld under the minimum number of observed approvals", () => {
    const metrics = summarize(
      withDecisions(approvals(RECORDING_OBSERVATION_MIN_DECISIONS - 1, 2)),
    );

    expect(metrics.rubberStampRate).toBeNull();
    expect(metrics.medianApprovalLatencyMs).toBe(1_000);
  });

  test("the rubber-stamp rate is computed once the minimum is reached", () => {
    const metrics = summarize(
      withDecisions(approvals(RECORDING_OBSERVATION_MIN_DECISIONS, 2)),
    );

    expect(metrics.rubberStampRate).toBeCloseTo(
      2 / RECORDING_OBSERVATION_MIN_DECISIONS,
    );
  });

  test("an unread approval that took its time is not a rubber stamp", () => {
    const slow = decision({
      key: "O:1.99",
      asked: 500,
      answered: 510,
      reviewDepth: ReviewDepth.None,
    });
    const metrics = summarize(
      withDecisions([
        ...approvals(RECORDING_OBSERVATION_MIN_DECISIONS - 1, 0),
        slow,
      ]),
    );

    expect(metrics.rubberStampRate).toBe(0);
  });

  test("unobserved decisions stay out of every rate and are counted on their own", () => {
    const unobserved = Array.from({ length: 3 }, (_, index) =>
      decision({
        key: `O:1.${50 + index}`,
        asked: 300 + index * 10,
        answered: 300 + index * 10 + 1,
        reviewDepth: null,
      }),
    );
    const unobservedReview = decision({
      key: "O:1.60",
      asked: 400,
      answered: 450,
      source: DecisionPointSource.PostTurnReview,
      reviewDepth: null,
    });
    const metrics = summarize(
      withDecisions([
        ...approvals(RECORDING_OBSERVATION_MIN_DECISIONS - 1, 1),
        ...unobserved,
        unobservedReview,
      ]),
    );

    expect(metrics.rubberStampRate).toBeNull();
    expect(metrics.unobservedDecisionCount).toBe(4);
    expect(metrics.decisionCount).toEqual({
      [DecisionPointSource.Edit]: RECORDING_OBSERVATION_MIN_DECISIONS - 1,
      [DecisionPointSource.Permission]: 0,
      [DecisionPointSource.PostTurnReview]: 0,
    });
    expect(metrics.reviewDepthCounts).toEqual({
      [ReviewDepth.None]: 1,
      [ReviewDepth.Glance]: 0,
      [ReviewDepth.Read]: RECORDING_OBSERVATION_MIN_DECISIONS - 2,
      [ReviewDepth.Verified]: 0,
    });
    expect(metrics.postTurnReviewRate).toBeNull();
  });

  test("hand edits soon after an applied edit or a finished turn count as manual fixes", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 900,
        decisions: [
          decision({
            key: "O:1.1",
            asked: 90,
            answered: 100,
            reviewDepth: ReviewDepth.Read,
          }),
          decision({
            key: "O:1.2",
            asked: 300,
            answered: 360,
            source: DecisionPointSource.PostTurnReview,
            reviewDepth: ReviewDepth.Glance,
          }),
          decision({
            key: "O:1.3",
            asked: 490,
            answered: 500,
            reviewDepth: ReviewDepth.Read,
            outcome: ObservedDecisionOutcome.Rejected,
            telemetryOutcome: DecisionPointOutcome.Rejected,
          }),
        ],
        steps: [
          // Within two minutes of the applied edit.
          step({
            key: "O:1.4",
            start: 130,
            end: 150,
            activity: ObservedActivity.EditingCode,
          }),
          // More than two minutes after it.
          step({
            key: "O:1.5",
            start: 230,
            end: 250,
            activity: ObservedActivity.EditingCode,
          }),
          // Soon after the finished turn.
          step({
            key: "O:1.6",
            start: 310,
            end: 330,
            activity: ObservedActivity.EditingCode,
          }),
          // Soon after a rejected edit, which changed nothing.
          step({
            key: "O:1.7",
            start: 510,
            end: 530,
            activity: ObservedActivity.EditingCode,
          }),
          // Not hand editing.
          step({
            key: "O:1.8",
            start: 105,
            end: 125,
            activity: ObservedActivity.RunningTests,
          }),
        ],
      }),
    ]);

    expect(metrics.manualFixAfterAgentCount).toBe(2);
    expect(metrics.rejectOrSteerCount).toBe(1);
  });

  test("a finished turn counts as verified when tests or the app ran before the next prompt", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 600,
        decisions: [
          decision({
            key: "O:1.1",
            asked: 100,
            answered: 200,
            source: DecisionPointSource.PostTurnReview,
            reviewDepth: ReviewDepth.Verified,
          }),
          decision({
            key: "O:1.2",
            asked: 300,
            answered: 400,
            source: DecisionPointSource.PostTurnReview,
            reviewDepth: ReviewDepth.None,
          }),
          // Never answered in view, so open to the window's end.
          decision({
            key: "O:1.3",
            asked: 500,
            answered: null,
            source: DecisionPointSource.PostTurnReview,
            reviewDepth: ReviewDepth.Read,
          }),
        ],
        steps: [
          step({
            key: "O:1.4",
            start: 150,
            end: 170,
            activity: ObservedActivity.RunningTests,
          }),
          step({
            key: "O:1.5",
            start: 250,
            end: 260,
            activity: ObservedActivity.RunningApp,
          }),
          step({
            key: "O:1.6",
            start: 550,
            end: 560,
            activity: ObservedActivity.RunningApp,
          }),
        ],
      }),
    ]);

    expect(metrics.verifiedAfterEditRate).toBeCloseTo(2 / 3);
    expect(metrics.postTurnReviewRate).toBeCloseTo(2 / 3);
  });

  test("with no finished turns the verified rate is null", () => {
    const metrics = summarize(withDecisions(approvals(2, 0)));

    expect(metrics.verifiedAfterEditRate).toBeNull();
    expect(metrics.postTurnReviewRate).toBeNull();
  });

  test("idle steps either side of a window seam merge into one stretch", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 300,
        steps: [
          step({
            key: "O:1.1",
            start: 200,
            end: 300,
            activity: ObservedActivity.Idle,
          }),
        ],
      }),
      observation({
        ordinal: 2,
        start: 300,
        end: 600,
        steps: [
          step({
            key: "O:2.1",
            start: 302,
            end: 400,
            activity: ObservedActivity.Idle,
          }),
          step({
            key: "O:2.2",
            start: 400,
            end: 500,
            activity: ObservedActivity.EditingCode,
          }),
          step({
            key: "O:2.3",
            start: 500,
            end: 550,
            activity: ObservedActivity.Idle,
          }),
        ],
      }),
    ]);

    expect(metrics.longestIdleMs).toBe(200_000);
    expect(metrics.idleMs).toBe(248_000);
  });

  test("idle steps further apart than the seam tolerance stay separate", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 300,
        steps: [
          step({
            key: "O:1.1",
            start: 0,
            end: 60,
            activity: ObservedActivity.Idle,
          }),
          step({
            key: "O:1.2",
            start: 70,
            end: 100,
            activity: ObservedActivity.Idle,
          }),
        ],
      }),
    ]);

    expect(metrics.longestIdleMs).toBe(60_000);
  });

  test("unhooked agent moments are counted apart from decisions", () => {
    const metrics = summarize([
      observation({
        ordinal: 1,
        start: 0,
        end: 300,
        decisions: [
          decision({ key: "O:1.1", asked: 10, reviewDepth: ReviewDepth.Read }),
        ],
        unhookedAgentMoments: [
          unhookedMoment({
            key: "O:1.2",
            seconds: 50,
            reviewDepth: ReviewDepth.None,
          }),
          unhookedMoment({
            key: "O:1.3",
            seconds: 80,
            reviewDepth: ReviewDepth.None,
          }),
          unhookedMoment({
            key: "O:1.4",
            seconds: 90,
            reviewDepth: ReviewDepth.Verified,
          }),
        ],
      }),
    ]);

    expect(metrics.unhookedAgentMomentCount).toBe(3);
    expect(metrics.unhookedReviewDepthCounts).toEqual({
      [ReviewDepth.None]: 2,
      [ReviewDepth.Glance]: 0,
      [ReviewDepth.Read]: 0,
      [ReviewDepth.Verified]: 1,
    });
    expect(metrics.decisionCount[DecisionPointSource.Edit]).toBe(1);
    expect(metrics.reviewDepthCounts[ReviewDepth.None]).toBe(0);
  });
});
