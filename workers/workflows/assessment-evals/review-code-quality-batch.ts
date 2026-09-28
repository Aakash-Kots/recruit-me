import {
  CODE_REVIEW_BATCH_MAX_SIZE,
  CODE_REVIEW_BATCH_RETRIES,
  CODE_REVIEW_BATCH_TIMEOUT,
  CODE_REVIEW_CAPACITY_ROUNDS,
  CODE_REVIEW_CAPACITY_WAIT,
  CODE_REVIEW_MAX_POLLS,
  CODE_REVIEW_POLL_INTERVAL,
} from "@/lib/constants/code-review";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeAbandonCodeReviewBatchActivity } from "../../activities/code-review/abandon-code-review-batch";
import { executeClaimCodeReviewBatchActivity } from "../../activities/code-review/claim-code-review-batch";
import { executeCollectCodeReviewBatchActivity } from "../../activities/code-review/collect-code-review-batch";
import { executePollCodeReviewBatchActivity } from "../../activities/code-review/poll-code-review-batch";
import { executeReleaseCodeReviewBatchActivity } from "../../activities/code-review/release-code-review-batch";
import { executeReserveCodeReviewCapacityActivity } from "../../activities/code-review/reserve-code-review-capacity";
import { executeStartCodeReviewBatchActivity } from "../../activities/code-review/start-code-review-batch";
import { executeStoreCodeReviewVerdictActivity } from "../../activities/code-review/store-code-review-verdict";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// batchEvents rules out singleton and idempotency, and a concurrency key would
// only see the first event, so neither guards this function: the claim does,
// turning a duplicate event into a no-op. A step that exhausts its retries
// throws into the catch, which abandons the batch; onFailure only sees the first
// event, so it covers a failed claim, and the stuck sweep covers the rest.
/** Review up to eight code-quality runs in one reviewer sandbox, one OpenCode slot per run. */
export const reviewCodeQualityBatchFunction = inngest.createFunction(
  {
    id: "assessment-evals-code-quality-batch",
    retries: CODE_REVIEW_BATCH_RETRIES,
    batchEvents: {
      maxSize: CODE_REVIEW_BATCH_MAX_SIZE,
      timeout: CODE_REVIEW_BATCH_TIMEOUT,
    },
    onFailure: async ({ event }) => {
      await executeFailEvalRunActivity({
        runId: event.data.event.data.runId,
        attempt: event.data.event.data.attempt,
        error: event.data.error.message,
      });
    },
  },
  {
    event: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
    if: `event.data.eval == '${AssessmentEval.CodeQuality}'`,
  },
  async ({ events, step, runId: batchId }) => {
    const runs = await step.run("claim", () =>
      executeClaimCodeReviewBatchActivity({
        requests: events.map((event) => event.data),
      }),
    );
    if (runs.length === 0) return;

    try {
      // Concurrency cannot cap sleeping batches, so live VMs are counted in
      // Postgres. The last round throws rather than returning false.
      for (let round = 1; ; round += 1) {
        const isReserved = await step.run(`reserve-${round}`, () =>
          executeReserveCodeReviewCapacityActivity({
            runs,
            batchId,
            isLastRound: round >= CODE_REVIEW_CAPACITY_ROUNDS,
          }),
        );
        if (isReserved) break;
        await step.sleep(`capacity-wait-${round}`, CODE_REVIEW_CAPACITY_WAIT);
      }

      const started = await step.run("start", () =>
        executeStartCodeReviewBatchActivity({ runs }),
      );
      const { providerSandboxId, slots } = started;
      if (providerSandboxId === null) return;

      // Rounds, not a fan-out, so a round index is stable on replay. A slot
      // still pending after the last round is collected as timed out.
      let pendingSlotIndexes = slots.map((slot) => slot.slotIndex);
      for (let round = 1; round <= CODE_REVIEW_MAX_POLLS; round += 1) {
        await step.sleep(`wait-${round}`, CODE_REVIEW_POLL_INTERVAL);
        const polled = await step.run(`poll-${round}`, () =>
          executePollCodeReviewBatchActivity({
            providerSandboxId,
            slotIndexes: pendingSlotIndexes,
          }),
        );
        pendingSlotIndexes = polled.pendingSlotIndexes;
        if (pendingSlotIndexes.length === 0) break;
      }

      const verdicts = await step.run("collect", () =>
        executeCollectCodeReviewBatchActivity({ providerSandboxId, slots }),
      );

      await step.run("release", () =>
        executeReleaseCodeReviewBatchActivity({ providerSandboxId, slots }),
      );

      for (const { runId, attempt, verdict } of verdicts) {
        await step.run(`store-${runId}`, () =>
          executeStoreCodeReviewVerdictActivity({ runId, attempt, verdict }),
        );
      }
    } catch (error) {
      // Runs already stored stay stored: every terminal write is guarded.
      await step.run("abandon", () =>
        executeAbandonCodeReviewBatchActivity({
          runs,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  },
);
