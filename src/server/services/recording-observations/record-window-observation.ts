import {
  RecordingObservationScope,
  type RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { addEvalRunCost } from "@/server/services/assessment-evals/add-eval-run-cost";
import { observeRecordingWindow } from "@/server/services/recording-observations/observe-recording-window";
import { storeRecordingObservation } from "@/server/services/recording-observations/store-recording-observation";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordWindowObservationInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  windowKey: string;
  /** The watermark the windows were listed under. */
  recordedBefore: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An unreadable window is stored too, so the record shows it was watched; a failed
// one stores nothing but still bills the run for the calls it made.
/** Observe one listed window of the recording for a run attempt, store what was seen and add its cost. */
export async function recordWindowObservation({
  runId,
  attempt,
  assessmentId,
  windowKey,
  recordedBefore,
  database = db,
}: RecordWindowObservationInput): Promise<RecordingObservationWindowOutcome> {
  const result = await observeRecordingWindow({
    assessmentId,
    windowKey,
    recordedBefore,
    database,
  });

  if (result.observation === null) {
    await addEvalRunCost({
      runId,
      attempt,
      costNanoUsd: result.usage?.costNanoUsd ?? null,
      database,
    });
    return result.outcome;
  }

  await storeRecordingObservation({
    scope: RecordingObservationScope.Window,
    runId,
    attempt,
    assessmentId,
    observation: result.observation,
    modelId: result.modelId,
    providerSlug: null,
    usage: result.usage,
    database,
  });
  return result.outcome;
}
