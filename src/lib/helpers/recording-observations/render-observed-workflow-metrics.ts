import {
  OBSERVED_ACTIVITY_LABELS,
  RECORDING_OBSERVATION_MIN_DECISIONS,
} from "@/lib/constants/recording-observations";
import {
  DecisionPointSource,
  ObservedActivity,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { ObservedWorkflowMetrics } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Counts per review depth, every depth named. */
function formatDepthCounts(counts: Record<ReviewDepth, number>): string {
  return Object.values(ReviewDepth)
    .map((depth) => `${depth} ${counts[depth]}`)
    .join(", ");
}

// A null rate says why it is missing, so the judge never reads silence as zero.
/** The whole-assessment metrics as the `<metrics>` block a judge reads. */
export function renderObservedWorkflowMetrics(metrics: ObservedWorkflowMetrics): string {
  const activityLine = Object.values(ObservedActivity)
    .filter((activity) => metrics.activityShare[activity] > 0)
    .toSorted(
      (left, right) => metrics.activityShare[right] - metrics.activityShare[left],
    )
    .map(
      (activity) =>
        `${OBSERVED_ACTIVITY_LABELS[activity]} ${formatPercent(metrics.activityShare[activity])}`,
    )
    .join(", ");
  const { decisionCount } = metrics;

  return [
    "<metrics>",
    `observed: ${formatDurationMs(metrics.observedMs)} of footage, recording coverage ${formatPercent(metrics.coverageRatio)}; ${pluralize(metrics.omittedWindowCount, "window")} left out by the cap, ${pluralize(metrics.undigestedWindowCount, "window")} undigested`,
    `activity: ${activityLine.length === 0 ? "no steps observed" : activityLine}`,
    `research share: ${formatPercent(metrics.researchShare)}`,
    `idle: ${formatDurationMs(metrics.idleMs)} in all, longest stretch ${formatDurationMs(metrics.longestIdleMs)}; off task: ${formatDurationMs(metrics.offTaskMs)}`,
    `observed decisions: ${decisionCount[DecisionPointSource.Edit]} edit, ${decisionCount[DecisionPointSource.Permission]} permission, ${decisionCount[DecisionPointSource.PostTurnReview]} post-turn review; ${metrics.unobservedDecisionCount} unobserved`,
    `review depth: ${formatDepthCounts(metrics.reviewDepthCounts)}`,
    `rubber-stamp rate: ${metrics.rubberStampRate === null ? `too few decisions (under ${RECORDING_OBSERVATION_MIN_DECISIONS} observed approvals)` : formatPercent(metrics.rubberStampRate)}`,
    `median approval latency: ${metrics.medianApprovalLatencyMs === null ? "no observed approvals" : formatDurationMs(metrics.medianApprovalLatencyMs)}`,
    `rejected, steered or interrupted: ${metrics.rejectOrSteerCount}`,
    `post-turn reviews read or verified: ${metrics.postTurnReviewRate === null ? "no observed post-turn reviews" : formatPercent(metrics.postTurnReviewRate)}`,
    `turns verified by running tests or the app: ${metrics.verifiedAfterEditRate === null ? "no turns with applied edits" : formatPercent(metrics.verifiedAfterEditRate)}`,
    `hand edits soon after an agent change: ${metrics.manualFixAfterAgentCount}`,
    `unhooked agent moments: ${metrics.unhookedAgentMomentCount} (${formatDepthCounts(metrics.unhookedReviewDepthCounts)})`,
    "</metrics>",
  ].join("\n");
}
