import { RECORDING_OBSERVATION_ATTEMPTS } from "@/lib/constants/recording-observations";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import {
  ObservationVisibility,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { GeminiCompletionError } from "@/lib/errors/ai";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import { buildWindowObservationRequest } from "@/lib/helpers/recording-observations/build-window-observation-request";
import { normalizeWindowObservation } from "@/lib/helpers/recording-observations/normalize-window-observation";
import { recordingWindowObservationSchema } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingObservationTuning,
  WindowObservationResult,
} from "@/lib/types/recording-observations";
import { createVideoCompletion } from "@/server/ai/video-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadRecordingObservationWindow } from "@/server/services/recording-observations/load-recording-observation-window";
import { withUploadedWindowClips } from "@/server/services/recording-observations/with-uploaded-window-clips";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveRecordingWindowInput = {
  assessmentId: string;
  windowKey: string;
  /** The watermark the windows were listed under. */
  recordedBefore: Date;
  /** Window size, frame rate and resolution; `DEFAULT_RECORDING_OBSERVATION_TUNING` when omitted. */
  tuning?: RecordingObservationTuning;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A second unusable answer leaves the window undigested rather than failing the run;
// quota, upload and configuration errors propagate to the caller's retry policy.
/** Watch one listed window of a work-session recording and describe it, never judge it. */
export async function observeRecordingWindow({
  assessmentId,
  windowKey,
  recordedBefore,
  tuning,
  database = db,
}: ObserveRecordingWindowInput): Promise<WindowObservationResult> {
  const context = await loadRecordingObservationWindow({
    assessmentId,
    windowKey,
    recordedBefore,
    windowSegments: tuning?.windowSegments,
    database,
  });
  if (context === null) {
    return {
      outcome: RecordingObservationWindowOutcome.WindowNotFound,
      observation: null,
      modelId: null,
      usage: null,
    };
  }

  const { window, decisionPoints, contextText } = context;
  const segments = window.clips.map((clip) => ({
    id: clip.segmentId,
    stream: AssessmentRecordingStream.Screen,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: clip.storageKey,
    mimeType: clip.mimeType,
    startedAt: clip.startedAt,
    endedAt: clip.endedAt,
  }));

  return withUploadedWindowClips({ segments }, async (clips) => {
    let usages: OpenRouterUsage[] = [];
    let previousAnswerError: string | null = null;

    for (let attempt = 1; attempt <= RECORDING_OBSERVATION_ATTEMPTS; attempt += 1) {
      const request = buildWindowObservationRequest({
        windowContext: contextText,
        decisionPoints,
        previousAnswerError,
      });
      try {
        const completion = await createVideoCompletion({
          stage: LlmCallStage.RecordingObservation,
          ...request,
          clips,
          schema: recordingWindowObservationSchema,
          tuning,
        });
        const observation = normalizeWindowObservation({
          observation: completion.data,
          window,
          decisionPoints,
        });
        return {
          outcome:
            observation.visibility === ObservationVisibility.Unreadable
              ? RecordingObservationWindowOutcome.Unreadable
              : RecordingObservationWindowOutcome.Observed,
          observation,
          modelId: completion.modelId,
          usage: sumOpenRouterUsage([...usages, completion.usage]) ?? completion.usage,
        };
      } catch (error) {
        if (!(error instanceof GeminiCompletionError)) throw error;
        if (error.usage !== null) usages = [...usages, error.usage];
        previousAnswerError = error.message;
      }
    }

    console.error(
      `[observe-recording-window] window ${windowKey} of assessment ${assessmentId} left undigested after ${RECORDING_OBSERVATION_ATTEMPTS} attempts: ${previousAnswerError}`,
    );
    return {
      outcome: RecordingObservationWindowOutcome.Failed,
      observation: null,
      modelId: null,
      usage: sumOpenRouterUsage(usages),
    };
  });
}
