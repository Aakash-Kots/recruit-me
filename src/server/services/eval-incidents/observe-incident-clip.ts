import {
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_TEXT_CALL_RESERVE_NANO_USD,
} from "@/lib/constants/assessment-evals";
import { DEFAULT_RECORDING_OBSERVATION_TUNING } from "@/lib/constants/recording-observation-media";
import { RECORDING_OBSERVATION_ATTEMPTS } from "@/lib/constants/recording-observations";
import { LlmCallStage, LlmProvider } from "@/lib/enums/ai";
import { IncidentRecordingStatus } from "@/lib/enums/eval-incidents";
import {
  GeminiCompletionError,
  GeminiFileProcessingError,
} from "@/lib/errors/ai";
import {
  buildIncidentClipRequest,
  normalizeIncidentClipAnswer,
} from "@/lib/helpers/eval-incidents/incident-clip-call";
import { toIncidentClips } from "@/lib/helpers/eval-incidents/incident-clips";
import { toWindowSegments } from "@/lib/helpers/recording-observations/build-observation-windows";
import { incidentClipAnswerSchema } from "@/lib/schemas";
import type { StoredIncidentRecordingWindow } from "@/lib/schemas";
import type {
  IncidentRecordingWrite,
  ObserveIncidentClipInput,
} from "@/lib/types/eval-incidents";
import { createVideoCompletion } from "@/server/ai/video-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { addEvalRunCost } from "@/server/services/assessment-evals/add-eval-run-cost";
import { readEvalRunBudget } from "@/server/services/assessment-evals/read-eval-run-budget";
import { loadObservationSegments } from "@/server/services/capture-annotations/helpers";
import {
  loadIncidentWindows,
  toStoredIncidentWindows,
} from "@/server/services/eval-incidents/helpers";
import { setIncidentRecording } from "@/server/services/eval-incidents/set-incident-recording";
import { withUploadedWindowClips } from "@/server/services/recording-observations/with-uploaded-window-clips";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveIncidentClipServiceInput = ObserveIncidentClipInput & {
  database?: DbOrTransaction;
};

type BareRecordingStatus =
  | IncidentRecordingStatus.Failed
  | IncidentRecordingStatus.SkippedCostCap;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether two key lists name the same incidents in the same order. */
function isSameKeys(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length && left.every((key, index) => key === right[index])
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A clip Gemini can't process, or a second unusable answer, leaves its incidents
// failed rather than failing the run; quota, config and storage errors propagate.
/** Watch one incident clip, answer its incidents' questions, and bill every attempt to the run. */
export async function observeIncidentClip({
  runId,
  attempt,
  sessionRecordId,
  assessmentId,
  clipKey,
  incidentKeys,
  database = db,
}: ObserveIncidentClipServiceInput): Promise<void> {
  const [plan, segments] = await Promise.all([
    loadIncidentWindows({ runId, attempt, sessionRecordId, database }),
    loadObservationSegments({ assessmentId, database }),
  ]);
  const storedWindows = toStoredIncidentWindows({ plan, keys: incidentKeys });
  const toBareWrites = (
    status: BareRecordingStatus,
  ): IncidentRecordingWrite[] =>
    storedWindows.map(({ key, window }) => ({
      key,
      recording: { ...window, status },
    }));
  const writeRecordings = (recordings: IncidentRecordingWrite[]) =>
    setIncidentRecording({ runId, attempt, recordings, database });

  // Footage deleted between steps can re-cut the clips; the listed one is gone.
  const clip = toIncidentClips({
    windows: plan.windows,
    segments,
    record: plan.record,
  }).clips.find((candidate) => candidate.key === clipKey);
  if (clip === undefined || !isSameKeys(clip.incidentKeys, incidentKeys)) {
    console.error(
      `[observe-incident-clip] clip ${clipKey} of run ${runId} attempt ${attempt} no longer cuts the same incidents`,
    );
    await writeRecordings(toBareWrites(IncidentRecordingStatus.Failed));
    return;
  }

  const hasBudget = async (): Promise<boolean> => {
    const { remainingNanoUsd } = await readEvalRunBudget({
      runId,
      attempt,
      database,
    });
    return remainingNanoUsd >= STEERING_TEXT_CALL_RESERVE_NANO_USD;
  };
  if (!(await hasBudget())) {
    await writeRecordings(toBareWrites(IncidentRecordingStatus.SkippedCostCap));
    return;
  }

  const billAttempt = (costNanoUsd: number | null, modelId: string) =>
    addEvalRunCost({
      runId,
      attempt,
      costNanoUsd,
      modelId,
      providerSlug: LlmProvider.Gemini,
      database,
    });
  const windowsByKey = new Map<string, StoredIncidentRecordingWindow>(
    storedWindows.map(({ key, window }) => [key, window]),
  );

  const observeClip = withUploadedWindowClips(
    { segments: toWindowSegments(clip) },
    async (uploaded): Promise<IncidentRecordingWrite[]> => {
      let previousAnswerError: string | null = null;

      for (
        let callAttempt = 1;
        callAttempt <= RECORDING_OBSERVATION_ATTEMPTS;
        callAttempt += 1
      ) {
        if (callAttempt > 1 && !(await hasBudget())) {
          return toBareWrites(IncidentRecordingStatus.SkippedCostCap);
        }
        try {
          const completion = await createVideoCompletion({
            stage: LlmCallStage.AssessmentEval,
            ...buildIncidentClipRequest({
              clip,
              incidents: plan.incidents,
              windows: plan.windows,
              previousAnswerError,
            }),
            clips: uploaded,
            schema: incidentClipAnswerSchema,
          });
          await billAttempt(completion.usage.costNanoUsd, completion.modelId);
          return normalizeIncidentClipAnswer({
            answer: completion.data,
            clip,
            incidents: plan.incidents,
            windows: plan.windows,
          }).flatMap(({ incidentKey, ...observation }) => {
            const window = windowsByKey.get(incidentKey);
            return window === undefined
              ? []
              : [
                  {
                    key: incidentKey,
                    recording: {
                      ...window,
                      status: IncidentRecordingStatus.Observed,
                      ...observation,
                      modelId: completion.modelId,
                      promptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
                    },
                  },
                ];
          });
        } catch (error) {
          if (!(error instanceof GeminiCompletionError)) throw error;
          // The error carries no model id, so the call is stamped with the one asked for.
          if (error.usage !== null) {
            await billAttempt(
              error.usage.costNanoUsd,
              DEFAULT_RECORDING_OBSERVATION_TUNING.modelId,
            );
          }
          previousAnswerError = error.message;
        }
      }

      console.error(
        `[observe-incident-clip] clip ${clipKey} of run ${runId} attempt ${attempt} left unanswered after ${RECORDING_OBSERVATION_ATTEMPTS} attempts: ${previousAnswerError}`,
      );
      return toBareWrites(IncidentRecordingStatus.Failed);
    },
  );

  try {
    await writeRecordings(await observeClip);
  } catch (error) {
    if (!(error instanceof GeminiFileProcessingError)) throw error;
    console.error(
      `[observe-incident-clip] clip ${clipKey} of run ${runId} attempt ${attempt} has a segment Gemini could not process: ${error.message}`,
    );
    await writeRecordings(toBareWrites(IncidentRecordingStatus.Failed));
  }
}
