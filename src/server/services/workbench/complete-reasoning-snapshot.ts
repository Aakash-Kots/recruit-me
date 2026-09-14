import { and, eq } from "drizzle-orm";
import { WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN } from "@/lib/constants/workbench";
import {
  ReasoningEvidenceKind,
  ReasoningSnapshotStatus,
  ReasoningSnapshotTrigger,
} from "@/lib/enums/workbench";
import { NotFoundError } from "@/lib/errors/common";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { ReasoningSessionWatermarks } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentReasoningSnapshot } from "@/server/db/schema";
import { deriveReasoningSlice } from "@/server/services/workbench/derive-reasoning-slice";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteReasoningSnapshotInput = {
  snapshotId: string;
  /** Every chunk the slice held; more than the per-run cap leaves a remainder. */
  totalChunkCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Settles the run's pending row as completed, scoped on the pending status so a
// late onFailure cannot reopen it. When the slice ran past the per-run chunk cap,
// only the processed chunks were folded in, so the watermarks roll back to their
// end and a final run with a remainder stays non-final for the sweep to re-enqueue.
/** Mark a reasoning snapshot completed, carrying any unprocessed chunks to the next run. */
export async function completeReasoningSnapshot({
  snapshotId,
  totalChunkCount,
  database = db,
}: CompleteReasoningSnapshotInput): Promise<void> {
  const [row] = await database
    .select({
      assessmentId: assessmentReasoningSnapshot.assessmentId,
      trigger: assessmentReasoningSnapshot.trigger,
      previousSnapshotId: assessmentReasoningSnapshot.previousSnapshotId,
      graph: assessmentReasoningSnapshot.graph,
      throughEventReceivedAt:
        assessmentReasoningSnapshot.throughEventReceivedAt,
      sessionWatermarks: assessmentReasoningSnapshot.sessionWatermarks,
      coveredCommitShas: assessmentReasoningSnapshot.coveredCommitShas,
    })
    .from(assessmentReasoningSnapshot)
    .where(eq(assessmentReasoningSnapshot.id, snapshotId))
    .limit(1);

  if (row === undefined) {
    throw new NotFoundError(`Reasoning snapshot ${snapshotId} was not found`);
  }

  const pending = and(
    eq(assessmentReasoningSnapshot.id, snapshotId),
    eq(assessmentReasoningSnapshot.status, ReasoningSnapshotStatus.Pending),
  );

  if (totalChunkCount <= WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN) {
    await database
      .update(assessmentReasoningSnapshot)
      .set({
        status: ReasoningSnapshotStatus.Completed,
        completedAt: new Date(),
        isFinal: row.trigger === ReasoningSnapshotTrigger.Final,
      })
      .where(pending);
    return;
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

  const priorNodes = previous?.graph.nodes ?? [];
  const priorLastNodeEndedAt =
    priorNodes.length === 0
      ? null
      : priorNodes.reduce<string>(
          (max, node) => (node.endedAt > max ? node.endedAt : max),
          priorNodes[0]?.endedAt ?? "",
        );

  const { slice, events, messages, commits } = await deriveReasoningSlice({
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

  const processedKeys = new Set(
    slice.chunks
      .slice(0, WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN)
      .flatMap((chunk) => [...chunk.refKeys]),
  );

  const base = previous ?? {
    throughEventReceivedAt: null,
    sessionWatermarks: {},
    coveredCommitShas: [],
  };

  const throughEventReceivedAt = events
    .filter((event) =>
      processedKeys.has(
        toReasoningEvidenceKey({
          kind: ReasoningEvidenceKind.SessionEvent,
          eventId: event.id,
        }),
      ),
    )
    .reduce<Date | null>(
      (max, event) =>
        max === null || event.receivedAt > max ? event.receivedAt : max,
      base.throughEventReceivedAt,
    );

  const sessionWatermarks = messages
    .filter((message) =>
      processedKeys.has(
        toReasoningEvidenceKey({
          kind: ReasoningEvidenceKind.AgentMessage,
          agentSessionId: message.agentSessionId,
          ordinal: message.ordinal,
        }),
      ),
    )
    .reduce<ReasoningSessionWatermarks>(
      (marks, message) => ({
        ...marks,
        [message.agentSessionId]: Math.max(
          marks[message.agentSessionId] ?? 0,
          message.ordinal,
        ),
      }),
      { ...base.sessionWatermarks },
    );

  const coveredCommitShas = [
    ...new Set([
      ...base.coveredCommitShas,
      ...commits
        .filter((commit) =>
          processedKeys.has(
            toReasoningEvidenceKey({
              kind: ReasoningEvidenceKind.Commit,
              sha: commit.sha,
            }),
          ),
        )
        .map((commit) => commit.sha),
    ]),
  ];

  await database
    .update(assessmentReasoningSnapshot)
    .set({
      status: ReasoningSnapshotStatus.Completed,
      completedAt: new Date(),
      isFinal: false,
      carriedOverRemainder: true,
      throughEventReceivedAt,
      sessionWatermarks,
      coveredCommitShas,
      countedCommitCount: coveredCommitShas.length,
    })
    .where(pending);
}
