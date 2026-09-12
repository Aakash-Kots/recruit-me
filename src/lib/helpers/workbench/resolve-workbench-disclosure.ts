import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { computeWorkbenchMetrics } from "@/lib/helpers/workbench/compute-workbench-metrics";
import type {
  ResolveWorkbenchDisclosureInput,
  WorkbenchDisclosure,
  WorkbenchMetrics,
  WorkbenchMetricsView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A sandbox that exists before its first rollup has activity but no numbers yet;
// the zero view lets the business see the panel rather than an empty state.
const EMPTY_METRICS: WorkbenchMetrics = computeWorkbenchMetrics({
  events: [],
  prompts: [],
  countedCommitShas: [],
  sessionCount: 0,
  worktreeCount: 0,
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Submitted is released even though it is not terminal: the candidate can no
// longer touch the work, so the mirror can open without letting them game it.
/** Whether the candidate may see their own workbench signals at this status. */
function isReleasedToCandidate(status: AssessmentStatus): boolean {
  return (
    status === AssessmentStatus.Submitted ||
    ASSESSMENT_TERMINAL_STATUSES.includes(status)
  );
}

/** The metrics the panel renders, dropping the rollup's internal watermark. */
function toWorkbenchMetricsView(metrics: WorkbenchMetrics): WorkbenchMetricsView {
  return {
    activeMs: metrics.activeMs,
    idleMs: metrics.idleMs,
    promptCount: metrics.promptCount,
    medianPromptGapMs: metrics.medianPromptGapMs,
    medianPromptChars: metrics.medianPromptChars,
    promptQualityMean: metrics.promptQualityMean,
    agentTurnCount: metrics.agentTurnCount,
    interruptCount: metrics.interruptCount,
    failedTurnCount: metrics.failedTurnCount,
    toolUseCount: metrics.toolUseCount,
    diffReviewMs: metrics.diffReviewMs,
    diffReviewCount: metrics.diffReviewCount,
    reviewAfterTurnRate: metrics.reviewAfterTurnRate,
    manualSaveCount: metrics.manualSaveCount,
    manualLinesChanged: metrics.manualLinesChanged,
    terminalCommandCount: metrics.terminalCommandCount,
    worktreeCount: metrics.worktreeCount,
    sessionCount: metrics.sessionCount,
    firstActivityAt: metrics.firstActivityAt,
    lastActivityAt: metrics.lastActivityAt,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The audience break is deliberate: the business sees signals as they land, but a
// candidate sees nothing until the work is out of their hands, so dwell timers and
// prompt counts can never be gamed against a target they can watch.
/** Resolve how an assessment's workbench mirror renders for one audience. */
export function resolveWorkbenchDisclosure({
  audience,
  status,
  metrics,
  hasSandbox,
}: ResolveWorkbenchDisclosureInput): WorkbenchDisclosure {
  if (metrics === null && !hasSandbox) {
    return { kind: WorkbenchDisclosureKind.NoActivity };
  }

  if (audience === DashboardAudience.Candidate && !isReleasedToCandidate(status)) {
    return { kind: WorkbenchDisclosureKind.PendingSubmission };
  }

  const resolved = metrics ?? EMPTY_METRICS;
  return {
    kind: WorkbenchDisclosureKind.Available,
    metrics: toWorkbenchMetricsView(resolved),
    coverage: { workbenchCommitShare: resolved.workbenchCommitShare },
  };
}
