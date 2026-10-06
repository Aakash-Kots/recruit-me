import type { GetStepTools } from "inngest";
import {
  CAPTURE_ANNOTATION_BATCH_SIZE,
  CAPTURE_ANNOTATION_LABEL_RETRIES,
} from "@/lib/constants/capture";
import { INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED } from "@/lib/constants/inngest-events";
import { RECORDING_OBSERVATION_PARALLEL_WINDOWS } from "@/lib/constants/recording-observations";
import {
  CaptureAnnotationKind,
  CaptureAnnotationLabelOutcomeKind,
} from "@/lib/enums/capture";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import type {
  CaptureAnnotationLabelOutcome,
  CaptureAnnotationRunAnswers,
} from "@/lib/types/capture-annotations";
import type { WindowObservationResult } from "@/lib/types/recording-observations";
import { executeCheckRecordingObservationFootageActivity } from "../../activities/capture-annotations/check-recording-observation-footage";
import { executeClaimAnnotationRunActivity } from "../../activities/capture-annotations/claim-annotation-run";
import { executeFailAnnotationRunActivity } from "../../activities/capture-annotations/fail-annotation-run";
import { executeLabelPromptIntentBatchActivity } from "../../activities/capture-annotations/label-prompt-intent-batch";
import { executeListObservationWindowsActivity } from "../../activities/capture-annotations/list-observation-windows";
import { executeListPromptIntentTurnsActivity } from "../../activities/capture-annotations/list-prompt-intent-turns";
import { executeObserveRecordingObservationWindowActivity } from "../../activities/capture-annotations/observe-recording-observation-window";
import { executeWriteAnnotationRunActivity } from "../../activities/capture-annotations/write-annotation-run";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LabelRunInput = {
  step: GetStepTools<typeof inngest>;
  sessionRecordId: string;
};

type LabelledRun = CaptureAnnotationRunAnswers & {
  /** The model that served the run; null when it had nothing to label. */
  modelId: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed on a turn id, never a position, so replay memoization stays aligned.
/** Label every prompt of a record in batches that run side by side. */
async function labelPromptIntents({
  step,
  sessionRecordId,
}: LabelRunInput): Promise<LabelledRun> {
  const turnIds = await step.run("list-items", () =>
    executeListPromptIntentTurnsActivity({ sessionRecordId }),
  );
  const batches = await Promise.all(
    splitIntoBatches(turnIds, CAPTURE_ANNOTATION_BATCH_SIZE).map((batch) =>
      step.run(`label-batch-${batch[0]}`, () =>
        executeLabelPromptIntentBatchActivity({
          sessionRecordId,
          turnIds: batch,
        }),
      ),
    ),
  );
  return {
    kind: CaptureAnnotationKind.PromptIntent,
    labels: batches.flatMap(({ labels }) => labels),
    modelId: batches.at(-1)?.servingModel ?? null,
  };
}

// Groups run one after another to bound Gemini's concurrent uploads; a retried
// step re-observes its own window alone.
/** Observe every window of a record's screen recording, a few at a time. */
async function observeRecordingWindows({
  step,
  sessionRecordId,
}: LabelRunInput): Promise<LabelledRun> {
  const windowKeys = await step.run("list-windows", () =>
    executeListObservationWindowsActivity({ sessionRecordId }),
  );
  const results = await splitIntoBatches(
    windowKeys,
    RECORDING_OBSERVATION_PARALLEL_WINDOWS,
  ).reduce<Promise<WindowObservationResult[]>>(
    async (observedSoFar, group) => [
      ...(await observedSoFar),
      ...(await Promise.all(
        group.map((windowKey) =>
          step.run(`observe-${windowKey}`, () =>
            executeObserveRecordingObservationWindowActivity({
              sessionRecordId,
              windowKey,
            }),
          ),
        ),
      )),
    ],
    Promise.resolve([]),
  );
  return {
    kind: CaptureAnnotationKind.RecordingObservation,
    windows: results.map(({ observation }) => observation),
    modelId: results.findLast(({ modelId }) => modelId !== null)?.modelId ?? null,
  };
}

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Each label or observe step loads its own texts and clips, so step history
// holds ids and answers, never prompt text; rows are written all at once.
/** Label a ready session record with one annotation kind in one run, or say why it can't be. */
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
  async ({ event, step }): Promise<CaptureAnnotationLabelOutcome> => {
    const { sessionRecordId, kind } = event.data;

    if (kind === CaptureAnnotationKind.RecordingObservation) {
      const reason = await step.run("check-footage", () =>
        executeCheckRecordingObservationFootageActivity({ sessionRecordId }),
      );
      if (reason !== null) {
        return { kind: CaptureAnnotationLabelOutcomeKind.Unavailable, reason };
      }
    }

    const { runId, isCompleted } = await step.run("read-or-claim", () =>
      executeClaimAnnotationRunActivity({ sessionRecordId, kind }),
    );
    if (isCompleted) return { kind: CaptureAnnotationLabelOutcomeKind.Run, runId };

    const labelled =
      kind === CaptureAnnotationKind.PromptIntent
        ? await labelPromptIntents({ step, sessionRecordId })
        : await observeRecordingWindows({ step, sessionRecordId });
    await step.run("write", () =>
      executeWriteAnnotationRunActivity({ runId, ...labelled }),
    );

    return { kind: CaptureAnnotationLabelOutcomeKind.Run, runId };
  },
);
