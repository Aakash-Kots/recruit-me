import {
  AssessmentDisclosureVersion,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { computeWorkbenchMetrics } from "@/lib/helpers/workbench/compute-workbench-metrics";
import { isReleasedToCandidate } from "@/lib/helpers/workbench/is-released-to-candidate";
import type {
  ResolveWorkbenchDisclosureInput,
  WorkbenchDisclosure,
  WorkbenchMetrics,
  WorkbenchMetricsView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// An assessment with activity but no rollup yet has no numbers; the zero view
// lets the business see the panel rather than an empty state.
const EMPTY_METRICS: WorkbenchMetrics = computeWorkbenchMetrics({
  events: [],
  prompts: [],
  countedCommitShas: [],
  sessionCount: 0,
  subagentTypeBySessionId: new Map(),
  worktreeCount: 0,
  presentSources: [],
  heartbeatSources: [],
  codeEditStatusCounts: [],
  disclosureVersion: AssessmentDisclosureVersion.V1,
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The metrics the panel renders, dropping the rollup's internal watermark. */
function toWorkbenchMetricsView(
  metrics: WorkbenchMetrics,
): WorkbenchMetricsView {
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
    subagentCount: metrics.subagentCount,
    subagentToolCallCount: metrics.subagentToolCallCount,
    subagentTypeCounts: metrics.subagentTypeCounts,
    permissionPromptCount: metrics.permissionPromptCount,
    compactionCount: metrics.compactionCount,
    planModePromptCount: metrics.planModePromptCount,
    rejectedEditCount: metrics.rejectedEditCount,
    modifiedEditCount: metrics.modifiedEditCount,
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
  hasActivity,
  prompts,
  sessions,
  reasoning,
  captureConfigChange,
  midSessionSettingsChange,
  snapshotsUnavailable,
}: ResolveWorkbenchDisclosureInput): WorkbenchDisclosure {
  if (metrics === null && !hasActivity) {
    return { kind: WorkbenchDisclosureKind.NoActivity };
  }

  if (
    audience === DashboardAudience.Candidate &&
    !isReleasedToCandidate(status)
  ) {
    return { kind: WorkbenchDisclosureKind.PendingSubmission };
  }

  const resolved = metrics ?? EMPTY_METRICS;
  return {
    kind: WorkbenchDisclosureKind.Available,
    metrics: toWorkbenchMetricsView(resolved),
    coverage: {
      workbenchCommitShare: resolved.workbenchCommitShare,
      captureConfigChange,
      midSessionSettingsChange,
      snapshotsUnavailable,
    },
    prompts,
    sessions,
    reasoning,
  };
}
