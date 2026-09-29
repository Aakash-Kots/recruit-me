import { describe, expect, test } from "vitest";
import { RECORDING_OBSERVATION_MIN_DECISIONS } from "@/lib/constants/recording-observations";
import {
  DecisionPointSource,
  ObservedActivity,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { renderObservedWorkflowMetrics } from "@/lib/helpers/recording-observations/render-observed-workflow-metrics";
import type { ObservedWorkflowMetrics } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_DEPTHS: Record<ReviewDepth, number> = {
  [ReviewDepth.None]: 0,
  [ReviewDepth.Glance]: 0,
  [ReviewDepth.Read]: 0,
  [ReviewDepth.Verified]: 0,
};

const NO_SHARES = Object.fromEntries(
  Object.values(ObservedActivity).map((activity) => [activity, 0]),
) as Record<ObservedActivity, number>;

/** Metrics with every rate present. */
const FULL: ObservedWorkflowMetrics = {
  observedMs: 600_000,
  coverageRatio: 0.95,
  omittedWindowCount: 1,
  undigestedWindowCount: 2,
  activityShare: {
    ...NO_SHARES,
    [ObservedActivity.EditingCode]: 0.25,
    [ObservedActivity.ExploringCode]: 0.75,
  },
  researchShare: 0,
  idleMs: 0,
  offTaskMs: 0,
  longestIdleMs: 0,
  decisionCount: {
    [DecisionPointSource.Edit]: 4,
    [DecisionPointSource.Permission]: 2,
    [DecisionPointSource.PostTurnReview]: 1,
  },
  reviewDepthCounts: { ...NO_DEPTHS, [ReviewDepth.Read]: 7 },
  unobservedDecisionCount: 3,
  rubberStampRate: 0.2,
  medianApprovalLatencyMs: 4_000,
  rejectOrSteerCount: 1,
  postTurnReviewRate: 1,
  verifiedAfterEditRate: 0.5,
  manualFixAfterAgentCount: 2,
  unhookedAgentMomentCount: 0,
  unhookedReviewDepthCounts: NO_DEPTHS,
};

/** Metrics where every rate is missing. */
const EMPTY: ObservedWorkflowMetrics = {
  ...FULL,
  activityShare: NO_SHARES,
  rubberStampRate: null,
  medianApprovalLatencyMs: null,
  postTurnReviewRate: null,
  verifiedAfterEditRate: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderObservedWorkflowMetrics", () => {
  test("the block is wrapped in <metrics> tags", () => {
    const lines = renderObservedWorkflowMetrics(FULL).split("\n");

    expect(lines[0]).toBe("<metrics>");
    expect(lines.at(-1)).toBe("</metrics>");
  });

  test("present rates render as whole percentages", () => {
    const text = renderObservedWorkflowMetrics(FULL);

    expect(text).toContain("rubber-stamp rate: 20%");
    expect(text).toContain("post-turn reviews read or verified: 100%");
    expect(text).toContain("turns verified by running tests or the app: 50%");
    expect(text).toContain("median approval latency: 4.0 s");
    expect(text).toContain(
      "observed decisions: 4 edit, 2 permission, 1 post-turn review; 3 unobserved",
    );
  });

  test("activities are listed largest share first, and zero shares are left out", () => {
    expect(renderObservedWorkflowMetrics(FULL)).toContain(
      "activity: Exploring the code 75%, Editing code 25%\n",
    );
  });

  test("each null rate says why it is missing", () => {
    const text = renderObservedWorkflowMetrics(EMPTY);

    expect(text).toContain(
      `rubber-stamp rate: too few decisions (under ${RECORDING_OBSERVATION_MIN_DECISIONS} observed approvals)`,
    );
    expect(text).toContain("median approval latency: no observed approvals");
    expect(text).toContain(
      "post-turn reviews read or verified: no observed post-turn reviews",
    );
    expect(text).toContain(
      "turns verified by running tests or the app: no turns with applied edits",
    );
    expect(text).toContain("activity: no steps observed");
  });
});
