import { ASSESSMENT_RECORDING_GAP_TOLERANCE_MS } from "@/lib/constants/assessment-recordings";
import {
  READ_REVIEW_DEPTHS,
  RECORDING_OBSERVATION_MANUAL_FIX_MS,
  RECORDING_OBSERVATION_MIN_DECISIONS,
  RECORDING_OBSERVATION_RUBBER_STAMP_MS,
} from "@/lib/constants/recording-observations";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservedActivity,
  ObservedDecisionOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { computeMedian } from "@/lib/helpers/common/compute-median";
import { toRate } from "@/lib/helpers/common/to-rate";
import type {
  ObservedWorkflowMetrics,
  StoredObservationStep,
  StoredObservedDecision,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeObservedWorkflowInput = {
  /** Observed windows only; failed, unreadable and missing ones are left out. */
  observations: readonly StoredWindowObservation[];
  /** Windows the run listed, after the cap. */
  listedWindowCount: number;
  omittedWindowCount: number;
  /** From the recording's coverage stamp. */
  coverageRatio: number;
};

type TimeSpan = {
  startMs: number;
  endMs: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROMPT_SOURCES: ReadonlySet<DecisionPointSource> = new Set([
  DecisionPointSource.Edit,
  DecisionPointSource.Permission,
]);

const REJECT_OR_STEER_OUTCOMES: ReadonlySet<ObservedDecisionOutcome> = new Set([
  ObservedDecisionOutcome.Rejected,
  ObservedDecisionOutcome.Steered,
  ObservedDecisionOutcome.Interrupted,
]);

const VERIFYING_ACTIVITIES: ReadonlySet<ObservedActivity> = new Set([
  ObservedActivity.RunningTests,
  ObservedActivity.RunningApp,
]);

const APPLIED_EDIT_OUTCOMES: ReadonlySet<DecisionPointOutcome> = new Set([
  DecisionPointOutcome.Applied,
  DecisionPointOutcome.Modified,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A step's span in milliseconds. */
function toSpan(step: StoredObservationStep): TimeSpan {
  return { startMs: Date.parse(step.startedAt), endMs: Date.parse(step.endedAt) };
}

/** A zeroed count or duration for every member of an enum. */
function zeroFor<TKey extends string>(keys: readonly TKey[]): Record<TKey, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<TKey, number>;
}

/** The count of each value in a list, zero for the ones that never appear. */
function countBy<TKey extends string>(
  keys: readonly TKey[],
  values: readonly TKey[],
): Record<TKey, number> {
  return values.reduce(
    (counts, value) => ({ ...counts, [value]: counts[value] + 1 }),
    zeroFor(keys),
  );
}

// Idle steps either side of a window seam are one stretch of idling, so spans a
// seam's width apart are merged before the longest is taken.
/** The longest run of idle time across every window. */
function findLongestIdleMs(steps: readonly StoredObservationStep[]): number {
  const merged = steps
    .filter((step) => step.activity === ObservedActivity.Idle)
    .map(toSpan)
    .toSorted((left, right) => left.startMs - right.startMs)
    .reduce<TimeSpan[]>((runs, span) => {
      const last = runs.at(-1);
      return last !== undefined &&
        span.startMs - last.endMs <= ASSESSMENT_RECORDING_GAP_TOLERANCE_MS
        ? [...runs.slice(0, -1), { ...last, endMs: Math.max(last.endMs, span.endMs) }]
        : [...runs, span];
    }, []);
  return Math.max(0, ...merged.map((span) => span.endMs - span.startMs));
}

// A post-turn review asks from the end of the turn, so a check run before the
// candidate prompted again counts as verifying what the agent did.
/** How many post-turn reviews saw tests or the app run before the next prompt. */
function countVerifiedTurns(
  observations: readonly StoredWindowObservation[],
  steps: readonly StoredObservationStep[],
): number {
  const verifyingStarts = steps
    .filter((step) => VERIFYING_ACTIVITIES.has(step.activity))
    .map((step) => Date.parse(step.startedAt));
  return observations.flatMap((observation) =>
    observation.decisions.filter((decision) => {
      if (decision.source !== DecisionPointSource.PostTurnReview) return false;
      const askedMs = Date.parse(decision.askedAt);
      // With no answer in view, the review stays open to the window's end.
      const endMs = Date.parse(decision.answeredAt ?? observation.endedAt);
      return verifyingStarts.some((startMs) => startMs >= askedMs && startMs <= endMs);
    }),
  ).length;
}

// Steps carry no path, so any hand edit soon after the agent changed code counts;
// each step counts once however many agent changes precede it.
/** How many hand-editing steps began shortly after the agent changed code. */
function countManualFixes(
  decisions: readonly StoredObservedDecision[],
  steps: readonly StoredObservationStep[],
): number {
  const agentChangeMs = decisions.flatMap((decision) => {
    if (decision.source === DecisionPointSource.PostTurnReview) {
      return [Date.parse(decision.askedAt)];
    }
    const isAppliedEdit =
      decision.source === DecisionPointSource.Edit &&
      decision.telemetryOutcome !== null &&
      APPLIED_EDIT_OUTCOMES.has(decision.telemetryOutcome);
    return isAppliedEdit && decision.answeredAt !== null
      ? [Date.parse(decision.answeredAt)]
      : [];
  });
  return steps.filter((step) => {
    if (step.activity !== ObservedActivity.EditingCode) return false;
    const startMs = Date.parse(step.startedAt);
    return agentChangeMs.some(
      (changeMs) =>
        startMs > changeMs && startMs - changeMs <= RECORDING_OBSERVATION_MANUAL_FIX_MS,
    );
  }).length;
}

// Every count comes from code, never a model. Review-depth numbers read observed
// decisions only: a skipped decision is unobserved, never evidence of a rubber stamp.
/** Whole-assessment workflow metrics from every observed window. */
export function summarizeObservedWorkflow({
  observations,
  listedWindowCount,
  omittedWindowCount,
  coverageRatio,
}: SummarizeObservedWorkflowInput): ObservedWorkflowMetrics {
  const activities = Object.values(ObservedActivity);
  const depths = Object.values(ReviewDepth);
  const steps = observations.flatMap((observation) => observation.steps);
  const decisions = observations.flatMap((observation) => observation.decisions);
  const observed = decisions.filter((decision) => decision.reviewDepth !== null);
  const moments = observations.flatMap((observation) => observation.unhookedAgentMoments);

  const activityMs = steps.reduce((totals, step) => {
    const { startMs, endMs } = toSpan(step);
    return { ...totals, [step.activity]: totals[step.activity] + (endMs - startMs) };
  }, zeroFor(activities));
  const stepMs = activities.reduce((total, activity) => total + activityMs[activity], 0);
  const activityShare = activities.reduce(
    (shares, activity) => ({
      ...shares,
      [activity]: stepMs === 0 ? 0 : activityMs[activity] / stepMs,
    }),
    zeroFor(activities),
  );

  const approvals = observed.filter(
    (decision) =>
      PROMPT_SOURCES.has(decision.source) &&
      decision.outcome === ObservedDecisionOutcome.Approved,
  );
  const rubberStamps = approvals.filter(
    (decision) =>
      decision.reviewDepth === ReviewDepth.None &&
      decision.latencyMs !== null &&
      decision.latencyMs < RECORDING_OBSERVATION_RUBBER_STAMP_MS,
  );
  const observedPostTurn = observed.filter(
    (decision) => decision.source === DecisionPointSource.PostTurnReview,
  );
  const postTurnCount = decisions.filter(
    (decision) => decision.source === DecisionPointSource.PostTurnReview,
  ).length;

  return {
    observedMs: observations.reduce(
      (total, observation) =>
        total + Date.parse(observation.endedAt) - Date.parse(observation.startedAt),
      0,
    ),
    coverageRatio,
    omittedWindowCount,
    undigestedWindowCount: Math.max(0, listedWindowCount - observations.length),
    activityShare,
    researchShare:
      activityShare[ObservedActivity.ResearchingWeb] +
      activityShare[ObservedActivity.ReadingDocs],
    idleMs: activityMs[ObservedActivity.Idle],
    offTaskMs: activityMs[ObservedActivity.OffTask],
    longestIdleMs: findLongestIdleMs(steps),
    decisionCount: countBy(
      Object.values(DecisionPointSource),
      observed.map((decision) => decision.source),
    ),
    reviewDepthCounts: countBy(
      depths,
      observed.flatMap((decision) =>
        decision.reviewDepth === null ? [] : [decision.reviewDepth],
      ),
    ),
    unobservedDecisionCount: decisions.length - observed.length,
    rubberStampRate:
      approvals.length < RECORDING_OBSERVATION_MIN_DECISIONS
        ? null
        : rubberStamps.length / approvals.length,
    medianApprovalLatencyMs: computeMedian(
      approvals.flatMap((decision) =>
        decision.latencyMs === null ? [] : [decision.latencyMs],
      ),
    ),
    rejectOrSteerCount: decisions.filter((decision) =>
      REJECT_OR_STEER_OUTCOMES.has(decision.outcome),
    ).length,
    postTurnReviewRate: toRate(
      observedPostTurn.filter(
        (decision) => decision.reviewDepth !== null && READ_REVIEW_DEPTHS.has(decision.reviewDepth),
      ).length,
      observedPostTurn.length,
    ),
    verifiedAfterEditRate: toRate(countVerifiedTurns(observations, steps), postTurnCount),
    manualFixAfterAgentCount: countManualFixes(decisions, steps),
    unhookedAgentMomentCount: moments.length,
    unhookedReviewDepthCounts: countBy(
      depths,
      moments.map((moment) => moment.reviewDepth),
    ),
  };
}
