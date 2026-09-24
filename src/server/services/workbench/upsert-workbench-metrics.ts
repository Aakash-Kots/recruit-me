import type { WorkbenchMetrics } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentWorkbenchMetrics } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertWorkbenchMetricsInput = {
  assessmentId: string;
  metrics: WorkbenchMetrics;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A full recompute overwrites the row wholesale, so every column is set on both
// the insert and the conflict update; computedAt stamps when this recompute ran.
/** Write an assessment's recomputed workbench rollup, replacing any prior row. */
export async function upsertWorkbenchMetrics({
  assessmentId,
  metrics,
  database = db,
}: UpsertWorkbenchMetricsInput): Promise<void> {
  const computedAt = new Date();
  const values = {
    assessmentId,
    promptCount: metrics.promptCount,
    medianPromptGapMs: metrics.medianPromptGapMs,
    medianPromptChars: metrics.medianPromptChars,
    activeMs: metrics.activeMs,
    idleMs: metrics.idleMs,
    agentTurnCount: metrics.agentTurnCount,
    interruptCount: metrics.interruptCount,
    failedTurnCount: metrics.failedTurnCount,
    toolUseCount: metrics.toolUseCount,
    manualSaveCount: metrics.manualSaveCount,
    manualLinesChanged: metrics.manualLinesChanged,
    terminalCommandCount: metrics.terminalCommandCount,
    diffReviewMs: metrics.diffReviewMs,
    diffReviewCount: metrics.diffReviewCount,
    reviewAfterTurnRate: metrics.reviewAfterTurnRate,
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
    workbenchCommitShare: metrics.workbenchCommitShare,
    promptQualityMean: metrics.promptQualityMean,
    firstActivityAt: metrics.firstActivityAt,
    lastActivityAt: metrics.lastActivityAt,
    computedThroughReceivedAt: metrics.computedThroughReceivedAt,
    computedAt,
  };

  await database
    .insert(assessmentWorkbenchMetrics)
    .values(values)
    .onConflictDoUpdate({
      target: assessmentWorkbenchMetrics.assessmentId,
      set: values,
    });
}
