import { and, desc, eq } from "drizzle-orm";
import { WORKBENCH_REASONING_PROMPT_VERSION } from "@/lib/constants/workbench";
import {
  ReasoningSnapshotStatus,
  ReasoningSnapshotTrigger,
} from "@/lib/enums/workbench";
import { ReasoningSnapshotSequenceConflictError } from "@/lib/errors/workbench";
import type { ReasoningGraph } from "@/lib/schemas";
import type {
  ClaimReasoningSnapshotInput,
  ClaimReasoningSnapshotResult,
  WorkbenchMetrics,
} from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentReasoningSnapshot,
  assessmentWorkbenchMetrics,
} from "@/server/db/schema";
import { deriveReasoningSlice } from "@/server/services/workbench/derive-reasoning-slice";
import { isUniqueViolation } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimReasoningSnapshotServiceInput = ClaimReasoningSnapshotInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The graph a first run extends before any node has been read. */
const EMPTY_GRAPH: ReasoningGraph = { nodes: [], edges: [] };

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Captures the upper watermark bounds now and stores them on the pending row, so a
// judge re-deriving the slice against those bounds sees exactly this activity even
// as newer telemetry lands. The sequence unique index is the race guard: two
// workers that both compute max+1 cannot both insert.
/** Open a pending reasoning snapshot for one run, or null when a scheduled run has nothing new. */
export async function claimReasoningSnapshot({
  assessmentId,
  trigger,
  database = db,
}: ClaimReasoningSnapshotServiceInput): Promise<ClaimReasoningSnapshotResult | null> {
  const [previous] = await database
    .select({
      id: assessmentReasoningSnapshot.id,
      graph: assessmentReasoningSnapshot.graph,
      narrative: assessmentReasoningSnapshot.narrative,
      openThreads: assessmentReasoningSnapshot.openThreads,
      throughEventReceivedAt:
        assessmentReasoningSnapshot.throughEventReceivedAt,
      sessionWatermarks: assessmentReasoningSnapshot.sessionWatermarks,
      coveredCommitShas: assessmentReasoningSnapshot.coveredCommitShas,
    })
    .from(assessmentReasoningSnapshot)
    .where(
      and(
        eq(assessmentReasoningSnapshot.assessmentId, assessmentId),
        eq(
          assessmentReasoningSnapshot.status,
          ReasoningSnapshotStatus.Completed,
        ),
      ),
    )
    .orderBy(desc(assessmentReasoningSnapshot.sequence))
    .limit(1);

  // The highest sequence over every row, so a failed run cannot hand its number
  // back and collide with the row that eventually replaces it.
  const [maxRow] = await database
    .select({ sequence: assessmentReasoningSnapshot.sequence })
    .from(assessmentReasoningSnapshot)
    .where(eq(assessmentReasoningSnapshot.assessmentId, assessmentId))
    .orderBy(desc(assessmentReasoningSnapshot.sequence))
    .limit(1);
  const sequence = (maxRow?.sequence ?? 0) + 1;

  const priorLastNodeEndedAt =
    previous === undefined || previous.graph.nodes.length === 0
      ? null
      : previous.graph.nodes.reduce<string>(
          (max, node) => (node.endedAt > max ? node.endedAt : max),
          previous.graph.nodes[0]?.endedAt ?? "",
        );

  const { slice, upper } = await deriveReasoningSlice({
    assessmentId,
    lower:
      previous === undefined
        ? null
        : {
            throughEventReceivedAt: previous.throughEventReceivedAt,
            sessionWatermarks: previous.sessionWatermarks,
            coveredCommitShas: previous.coveredCommitShas,
          },
    upper: null,
    priorLastNodeEndedAt,
    database,
  });

  const isEmptySlice = slice.chunks.length === 0;

  // A scheduled run only exists to describe new work; with none, it leaves no row
  // to orphan. A final run always writes, so the graph gains an isFinal record.
  if (isEmptySlice && trigger === ReasoningSnapshotTrigger.Scheduled) {
    return null;
  }

  const [metricsSnapshot] = await database
    .select({
      promptCount: assessmentWorkbenchMetrics.promptCount,
      medianPromptGapMs: assessmentWorkbenchMetrics.medianPromptGapMs,
      medianPromptChars: assessmentWorkbenchMetrics.medianPromptChars,
      activeMs: assessmentWorkbenchMetrics.activeMs,
      idleMs: assessmentWorkbenchMetrics.idleMs,
      agentTurnCount: assessmentWorkbenchMetrics.agentTurnCount,
      interruptCount: assessmentWorkbenchMetrics.interruptCount,
      failedTurnCount: assessmentWorkbenchMetrics.failedTurnCount,
      toolUseCount: assessmentWorkbenchMetrics.toolUseCount,
      manualSaveCount: assessmentWorkbenchMetrics.manualSaveCount,
      manualLinesChanged: assessmentWorkbenchMetrics.manualLinesChanged,
      terminalCommandCount: assessmentWorkbenchMetrics.terminalCommandCount,
      diffReviewMs: assessmentWorkbenchMetrics.diffReviewMs,
      diffReviewCount: assessmentWorkbenchMetrics.diffReviewCount,
      reviewAfterTurnRate: assessmentWorkbenchMetrics.reviewAfterTurnRate,
      worktreeCount: assessmentWorkbenchMetrics.worktreeCount,
      sessionCount: assessmentWorkbenchMetrics.sessionCount,
      subagentCount: assessmentWorkbenchMetrics.subagentCount,
      subagentToolCallCount: assessmentWorkbenchMetrics.subagentToolCallCount,
      subagentTypeCounts: assessmentWorkbenchMetrics.subagentTypeCounts,
      permissionPromptCount: assessmentWorkbenchMetrics.permissionPromptCount,
      compactionCount: assessmentWorkbenchMetrics.compactionCount,
      planModePromptCount: assessmentWorkbenchMetrics.planModePromptCount,
      rejectedEditCount: assessmentWorkbenchMetrics.rejectedEditCount,
      modifiedEditCount: assessmentWorkbenchMetrics.modifiedEditCount,
      workbenchCommitShare: assessmentWorkbenchMetrics.workbenchCommitShare,
      promptQualityMean: assessmentWorkbenchMetrics.promptQualityMean,
      firstActivityAt: assessmentWorkbenchMetrics.firstActivityAt,
      lastActivityAt: assessmentWorkbenchMetrics.lastActivityAt,
      computedThroughReceivedAt:
        assessmentWorkbenchMetrics.computedThroughReceivedAt,
    })
    .from(assessmentWorkbenchMetrics)
    .where(eq(assessmentWorkbenchMetrics.assessmentId, assessmentId))
    .limit(1);

  const stored: WorkbenchMetrics | null = metricsSnapshot ?? null;

  try {
    const [inserted] = await database
      .insert(assessmentReasoningSnapshot)
      .values({
        assessmentId,
        sequence,
        previousSnapshotId: previous?.id ?? null,
        trigger,
        status: ReasoningSnapshotStatus.Pending,
        graph: previous?.graph ?? EMPTY_GRAPH,
        narrative: previous?.narrative ?? "",
        openThreads: previous?.openThreads ?? [],
        throughEventReceivedAt: upper.throughEventReceivedAt,
        sessionWatermarks: upper.sessionWatermarks,
        coveredCommitShas: upper.coveredCommitShas,
        countedCommitCount: upper.coveredCommitShas.length,
        metricsSnapshot: stored,
        promptVersion: WORKBENCH_REASONING_PROMPT_VERSION,
      })
      .returning({ id: assessmentReasoningSnapshot.id });

    if (inserted === undefined) {
      throw new ReasoningSnapshotSequenceConflictError();
    }

    return {
      snapshotId: inserted.id,
      sequence,
      chunkKeys: slice.chunks.map((chunk) => chunk.key),
      isEmptySlice,
    };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ReasoningSnapshotSequenceConflictError();
    }
    throw error;
  }
}
