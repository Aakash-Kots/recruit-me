import type { ActivityMetrics } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentActivityMetrics } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertActivityMetricsInput = {
  assessmentId: string;
  metrics: ActivityMetrics;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A full recompute overwrites the row wholesale, so every column is set on both
// the insert and the conflict update; computedAt stamps when this recompute ran.
/** Write an assessment's recomputed activity metrics rollup, replacing any prior row. */
export async function upsertActivityMetrics({
  assessmentId,
  metrics,
  database = db,
}: UpsertActivityMetricsInput): Promise<void> {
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
    firstActivityAt: metrics.firstActivityAt,
    lastActivityAt: metrics.lastActivityAt,
    computedThroughReceivedAt: metrics.computedThroughReceivedAt,
    computedAt,
  };

  await database
    .insert(assessmentActivityMetrics)
    .values(values)
    .onConflictDoUpdate({
      target: assessmentActivityMetrics.assessmentId,
      set: values,
    });
}
