import {
  CAPTURE_ANNOTATION_BATCH_SIZE,
  CAPTURE_ANNOTATION_LABEL_RETRIES,
} from "@/lib/constants/capture";
import { INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED } from "@/lib/constants/inngest-events";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import { executeClaimAnnotationRunActivity } from "../../activities/capture-annotations/claim-annotation-run";
import { executeFailAnnotationRunActivity } from "../../activities/capture-annotations/fail-annotation-run";
import { executeLabelPromptIntentBatchActivity } from "../../activities/capture-annotations/label-prompt-intent-batch";
import { executeWriteAnnotationRunActivity } from "../../activities/capture-annotations/write-annotation-run";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Batches run side by side; each step loads its own texts, so step history
// holds turn ids and labels, never prompt text.
/** Label every prompt of a ready session record in one run, written all at once. */
export const captureAnnotationLabelFunction = inngest.createFunction(
  {
    id: "capture-annotation-label",
    retries: CAPTURE_ANNOTATION_LABEL_RETRIES,
    concurrency: {
      key: 'event.data.sessionRecordId + "-" + event.data.kind',
      limit: 1,
    },
    onFailure: async ({ event, error }) => {
      const { sessionRecordId, kind } = event.data.event.data;
      console.error(
        `[capture-annotation-label] gave up on ${kind} for record ${sessionRecordId}: ${error.message}`,
      );
      await executeFailAnnotationRunActivity({ sessionRecordId, kind });
    },
  },
  { event: INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED },
  async ({ event, step }) => {
    const { sessionRecordId, kind } = event.data;

    const claim = await step.run("read-or-claim", () =>
      executeClaimAnnotationRunActivity({ sessionRecordId, kind }),
    );
    const { runId } = claim;
    if (claim.isCompleted) return { runId };

    // Keyed on a turn id, never a position, so replay memoization stays aligned.
    const batches = await Promise.all(
      splitIntoBatches(claim.turnIds, CAPTURE_ANNOTATION_BATCH_SIZE).map(
        (turnIds) =>
          step.run(`label-batch-${turnIds[0]}`, () =>
            executeLabelPromptIntentBatchActivity({ sessionRecordId, turnIds }),
          ),
      ),
    );

    await step.run("write", () =>
      executeWriteAnnotationRunActivity({
        runId,
        labels: batches.flatMap(({ labels }) => labels),
        modelId: batches.at(-1)?.servingModel ?? null,
      }),
    );

    return { runId };
  },
);
