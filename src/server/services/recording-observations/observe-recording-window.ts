import { RECORDING_OBSERVATION_ATTEMPTS } from "@/lib/constants/recording-observations";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import {
  GeminiCompletionError,
  GeminiFileProcessingError,
} from "@/lib/errors/ai";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import { buildWindowObservationRequest } from "@/lib/helpers/recording-observations/build-window-observation-request";
import { normalizeWindowObservation } from "@/lib/helpers/recording-observations/normalize-window-observation";
import { recordingObservationSchema } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingObservationTuning,
  RecordingObservationWindow,
  RecordingObservationWindowContext,
  WindowObservationResult,
} from "@/lib/types/recording-observations";
import { createVideoCompletion } from "@/server/ai/video-completion";
import { withUploadedWindowClips } from "@/server/services/recording-observations/with-uploaded-window-clips";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveRecordingWindowInput = RecordingObservationWindowContext & {
  assessmentId: string;
  window: RecordingObservationWindow;
  /** Window size, frame rate and resolution; `DEFAULT_RECORDING_OBSERVATION_TUNING` when omitted. */
  tuning?: RecordingObservationTuning;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A window the model never usefully answered for, with what its attempts cost. */
function toFailedWindowResult(
  window: RecordingObservationWindow,
  usage: OpenRouterUsage | null,
): WindowObservationResult {
  return {
    observation: {
      windowKey: window.key,
      rangeStart: window.startedAt.toISOString(),
      rangeEnd: window.endedAt.toISOString(),
      outcome: RecordingObservationWindowOutcome.Failed,
      visibility: null,
      segmentCount: window.clips.length,
      items: [],
    },
    modelId: null,
    usage,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A clip Gemini can't process, or a second unusable answer, leaves the window
// undigested rather than failing the run; quota and configuration errors propagate.
/** Watch one window of a work-session recording and describe it, never judge it. */
export async function observeRecordingWindow({
  assessmentId,
  window,
  contextText,
  contextTurnKeys,
  tuning,
}: ObserveRecordingWindowInput): Promise<WindowObservationResult> {
  const segments = window.clips.map((clip) => ({
    id: clip.segmentId,
    stream: AssessmentRecordingStream.Screen,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: clip.storageKey,
    mimeType: clip.mimeType,
    startedAt: clip.startedAt,
    endedAt: clip.endedAt,
  }));

  const observeClips = withUploadedWindowClips({ segments }, async (clips) => {
    let usages: OpenRouterUsage[] = [];
    let previousAnswerError: string | null = null;

    for (
      let attempt = 1;
      attempt <= RECORDING_OBSERVATION_ATTEMPTS;
      attempt += 1
    ) {
      const request = buildWindowObservationRequest({
        windowContext: contextText,
        previousAnswerError,
      });
      try {
        const completion = await createVideoCompletion({
          stage: LlmCallStage.RecordingObservation,
          ...request,
          clips,
          schema: recordingObservationSchema,
          tuning,
        });
        return {
          observation: normalizeWindowObservation({
            observation: completion.data,
            window,
            contextTurnKeys,
          }),
          modelId: completion.modelId,
          usage:
            sumOpenRouterUsage([...usages, completion.usage]) ??
            completion.usage,
        };
      } catch (error) {
        if (!(error instanceof GeminiCompletionError)) throw error;
        if (error.usage !== null) usages = [...usages, error.usage];
        previousAnswerError = error.message;
      }
    }

    console.error(
      `[observe-recording-window] window ${window.key} of assessment ${assessmentId} left undigested after ${RECORDING_OBSERVATION_ATTEMPTS} attempts: ${previousAnswerError}`,
    );
    return toFailedWindowResult(window, sumOpenRouterUsage(usages));
  });

  try {
    return await observeClips;
  } catch (error) {
    if (!(error instanceof GeminiFileProcessingError)) throw error;
    console.error(
      `[observe-recording-window] window ${window.key} of assessment ${assessmentId} has a clip Gemini could not process: ${error.message}`,
    );
    return toFailedWindowResult(window, null);
  }
}
