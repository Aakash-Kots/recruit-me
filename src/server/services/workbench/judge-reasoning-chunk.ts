import { eq } from "drizzle-orm";
import { MODEL_WORKBENCH_REASONING_GRAPH } from "@/lib/constants/models";
import {
  WORKBENCH_REASONING_MAX_DROPPED_NODE_RATIO,
  WORKBENCH_REASONING_MAX_NEW_NODES_PER_CHUNK,
  WORKBENCH_REASONING_MAX_NODES,
  WORKBENCH_REASONING_TIMEOUT_MS,
  WORKBENCH_REASONING_VERIFY_ATTEMPTS,
} from "@/lib/constants/workbench";
import { LlmCallStage, LlmProvider, ReasoningEffort } from "@/lib/enums/ai";
import { NotFoundError } from "@/lib/errors/common";
import { buildReasoningMessages } from "@/lib/helpers/workbench/build-reasoning-messages";
import { mergeReasoningGraphDelta } from "@/lib/helpers/workbench/merge-reasoning-graph-delta";
import { verifyReasoningEvidence } from "@/lib/helpers/workbench/verify-reasoning-evidence";
import { reasoningGraphDeltaSchema, type ReasoningGraphDelta } from "@/lib/schemas";
import type {
  JudgeReasoningChunkResult,
  VerifiedReasoningDelta,
} from "@/lib/types/workbench";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  assessmentReasoningSnapshot,
} from "@/server/db/schema";
import { deriveReasoningSlice } from "@/server/services/workbench/derive-reasoning-slice";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeReasoningChunkInput = {
  snapshotId: string;
  chunkKey: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The 12-node ceiling is enforced here, not in the schema: providers ignore JSON
// Schema maxItems, so the extras are dropped before the delta is verified.
/** Keep only the first few new nodes one chunk's pass may add. */
function capNewNodes(delta: ReasoningGraphDelta): ReasoningGraphDelta {
  return {
    ...delta,
    newNodes: delta.newNodes.slice(0, WORKBENCH_REASONING_MAX_NEW_NODES_PER_CHUNK),
  };
}

/** The cited keys the chunk never showed, for the retry turn to name back. */
function unresolvedKeys(
  delta: ReasoningGraphDelta,
  refKeys: Set<string>,
): string {
  return [
    ...new Set(
      delta.newNodes
        .flatMap((node) => node.evidenceRefs)
        .filter((key) => !refKeys.has(key)),
    ),
  ].join(", ");
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Re-derives the slice from the row's stored bounds — deterministic, so a retry of
// the whole step judges the same activity — takes one chunk by key, and folds its
// verified delta into the row's running graph. A pass that loses too many nodes to
// unshown citations is retried once with those keys named back.
/** Judge one chunk of activity into the snapshot's graph and record the drop counts. */
export async function judgeReasoningChunk({
  snapshotId,
  chunkKey,
  database = db,
}: JudgeReasoningChunkInput): Promise<JudgeReasoningChunkResult> {
  const [row] = await database
    .select({
      assessmentId: assessmentReasoningSnapshot.assessmentId,
      sequence: assessmentReasoningSnapshot.sequence,
      previousSnapshotId: assessmentReasoningSnapshot.previousSnapshotId,
      graph: assessmentReasoningSnapshot.graph,
      narrative: assessmentReasoningSnapshot.narrative,
      openThreads: assessmentReasoningSnapshot.openThreads,
      throughEventReceivedAt:
        assessmentReasoningSnapshot.throughEventReceivedAt,
      sessionWatermarks: assessmentReasoningSnapshot.sessionWatermarks,
      coveredCommitShas: assessmentReasoningSnapshot.coveredCommitShas,
      chunkCount: assessmentReasoningSnapshot.chunkCount,
      addedNodeCount: assessmentReasoningSnapshot.addedNodeCount,
      droppedNodeCount: assessmentReasoningSnapshot.droppedNodeCount,
      droppedRefCount: assessmentReasoningSnapshot.droppedRefCount,
    })
    .from(assessmentReasoningSnapshot)
    .where(eq(assessmentReasoningSnapshot.id, snapshotId))
    .limit(1);

  if (row === undefined) {
    throw new NotFoundError(`Reasoning snapshot ${snapshotId} was not found`);
  }

  const previous =
    row.previousSnapshotId === null
      ? null
      : (
          await database
            .select({
              graph: assessmentReasoningSnapshot.graph,
              throughEventReceivedAt:
                assessmentReasoningSnapshot.throughEventReceivedAt,
              sessionWatermarks: assessmentReasoningSnapshot.sessionWatermarks,
              coveredCommitShas: assessmentReasoningSnapshot.coveredCommitShas,
            })
            .from(assessmentReasoningSnapshot)
            .where(eq(assessmentReasoningSnapshot.id, row.previousSnapshotId))
            .limit(1)
        )[0] ?? null;

  const [briefRow] = await database
    .select({ body: assessmentBrief.body })
    .from(assessment)
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, assessment.briefId))
    .where(eq(assessment.id, row.assessmentId))
    .limit(1);

  const priorNodes = previous?.graph.nodes ?? [];
  const priorLastNodeEndedAt =
    priorNodes.length === 0
      ? null
      : priorNodes.reduce<string>(
          (max, node) => (node.endedAt > max ? node.endedAt : max),
          priorNodes[0]?.endedAt ?? "",
        );

  const { slice } = await deriveReasoningSlice({
    assessmentId: row.assessmentId,
    lower:
      previous === null
        ? null
        : {
            throughEventReceivedAt: previous.throughEventReceivedAt,
            sessionWatermarks: previous.sessionWatermarks,
            coveredCommitShas: previous.coveredCommitShas,
          },
    upper: {
      throughEventReceivedAt: row.throughEventReceivedAt,
      sessionWatermarks: row.sessionWatermarks,
      coveredCommitShas: row.coveredCommitShas,
    },
    priorLastNodeEndedAt,
    database,
  });

  const chunk = slice.chunks.find((candidate) => candidate.key === chunkKey);
  if (chunk === undefined) {
    throw new NotFoundError(
      `Chunk ${chunkKey} is not in snapshot ${snapshotId}'s slice`,
    );
  }

  const nodesRemaining = Math.max(
    0,
    WORKBENCH_REASONING_MAX_NODES - row.graph.nodes.length,
  );

  let verified: VerifiedReasoningDelta | null = null;
  let servingModel: string | null = null;
  let failureSummary: string | null = null;

  for (let attempt = 0; attempt < WORKBENCH_REASONING_VERIFY_ATTEMPTS; attempt += 1) {
    const completion = await createStructuredCompletion({
      model: MODEL_WORKBENCH_REASONING_GRAPH,
      provider: LlmProvider.OpenRouter,
      schema: reasoningGraphDeltaSchema,
      schemaName: "workbench_reasoning_graph_delta",
      stage: LlmCallStage.WorkbenchReasoningGraph,
      reasoningEffort: ReasoningEffort.Medium,
      timeoutMs: WORKBENCH_REASONING_TIMEOUT_MS,
      messages: buildReasoningMessages({
        briefBody: briefRow?.body ?? null,
        priorNodes: row.graph.nodes,
        priorNarrative: row.narrative,
        openThreads: row.openThreads,
        nodesRemaining,
        chunkText: chunk.text,
        failureSummary,
      }),
    });
    servingModel = completion.servingModel;

    const capped = capNewNodes(completion.data);
    verified = verifyReasoningEvidence({
      delta: capped,
      refKeys: chunk.refKeys,
      promptKeys: chunk.promptKeys,
    });

    const attempted = capped.newNodes.length;
    const isLastAttempt = attempt + 1 >= WORKBENCH_REASONING_VERIFY_ATTEMPTS;
    if (
      isLastAttempt ||
      attempted === 0 ||
      verified.droppedNodeCount / attempted <=
        WORKBENCH_REASONING_MAX_DROPPED_NODE_RATIO
    ) {
      break;
    }
    failureSummary = unresolvedKeys(capped, chunk.refKeys);
  }

  // The loop always runs at least once and assigns on every pass.
  if (verified === null) {
    throw new NotFoundError(`Reasoning snapshot ${snapshotId} judged nothing`);
  }

  const merged = mergeReasoningGraphDelta({
    graph: row.graph,
    delta: verified.delta,
    sequence: row.sequence,
    evidenceTimes: slice.refIndex,
  });

  const droppedNodeCount = merged.droppedNodeCount + verified.droppedNodeCount;

  await database
    .update(assessmentReasoningSnapshot)
    .set({
      graph: merged.graph,
      narrative: merged.narrative,
      openThreads: merged.openThreads,
      chunkCount: row.chunkCount + 1,
      addedNodeCount: row.addedNodeCount + merged.addedNodeCount,
      droppedNodeCount: row.droppedNodeCount + droppedNodeCount,
      droppedRefCount: row.droppedRefCount + verified.droppedRefCount,
      modelId: servingModel,
    })
    .where(eq(assessmentReasoningSnapshot.id, snapshotId));

  return {
    addedNodeCount: merged.addedNodeCount,
    droppedNodeCount,
    droppedRefCount: verified.droppedRefCount,
  };
}
