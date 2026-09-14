import { INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT } from "@/lib/constants/inngest-events";
import {
  WORKBENCH_REASONING_CONCURRENCY,
  WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN,
  WORKBENCH_REASONING_RETRIES,
} from "@/lib/constants/workbench";
import { executeClaimReasoningSnapshotActivity } from "../../activities/workbench/claim-reasoning-snapshot";
import { executeCompleteReasoningSnapshotActivity } from "../../activities/workbench/complete-reasoning-snapshot";
import { executeFailReasoningSnapshotActivity } from "../../activities/workbench/fail-reasoning-snapshot";
import { executeJudgeReasoningChunkActivity } from "../../activities/workbench/judge-reasoning-chunk";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// The claim captures the slice bounds so every judge re-derives the same activity;
// each chunk folds into the row's running graph, and the complete step settles it
// (carrying any chunks past the per-run cap to the next run). Singleton skip keeps
// one run per assessment, and the guarded onFailure fails only the pending row so
// a late failure cannot reopen one a completed run already wrote.
/** Build one cumulative reasoning snapshot for an assessment, one judge call per chunk. */
export const snapshotReasoningFunction = inngest.createFunction(
  {
    id: "workbench-snapshot-reasoning",
    retries: WORKBENCH_REASONING_RETRIES,
    concurrency: { limit: WORKBENCH_REASONING_CONCURRENCY },
    singleton: { key: "event.data.assessmentId", mode: "skip" },
    onFailure: async ({ event }) => {
      await executeFailReasoningSnapshotActivity({
        assessmentId: event.data.event.data.assessmentId,
        error: event.data.error.message,
      });
    },
  },
  { event: INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT },
  async ({ event, step }) => {
    const { assessmentId, trigger } = event.data;

    const claim = await step.run("claim", () =>
      executeClaimReasoningSnapshotActivity({ assessmentId, trigger }),
    );

    // A scheduled run with nothing new leaves no pending row to settle.
    if (claim === null) return;

    // A final run over no new activity clones the prior graph forward as the
    // final record: the pending row already copied it, so completing it with no
    // chunks stamps isFinal without a single model call.
    if (claim.isEmptySlice) {
      await step.run("complete-forward", () =>
        executeCompleteReasoningSnapshotActivity({
          snapshotId: claim.snapshotId,
          totalChunkCount: 0,
        }),
      );
      return;
    }

    for (const chunkKey of claim.chunkKeys.slice(
      0,
      WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN,
    )) {
      await step.run(`judge-${chunkKey}`, () =>
        executeJudgeReasoningChunkActivity({
          snapshotId: claim.snapshotId,
          chunkKey,
        }),
      );
    }

    await step.run("complete-snapshot", () =>
      executeCompleteReasoningSnapshotActivity({
        snapshotId: claim.snapshotId,
        totalChunkCount: claim.chunkKeys.length,
      }),
    );
  },
);
