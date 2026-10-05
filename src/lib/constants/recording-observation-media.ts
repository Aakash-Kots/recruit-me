import { MediaResolution } from "@google/genai";
import { MODEL_RECORDING_OBSERVATION } from "@/lib/constants/models";
import { RECORDING_OBSERVATION_FPS } from "@/lib/constants/recording-observations";
import { RecordingObservationResolution } from "@/lib/enums/recording-observations";
import type { RecordingObservationTuning } from "@/lib/types/recording-observations";

// Apart from the other recording-observation constants because these import the
// Gemini SDK at runtime, and schemas.ts, which the client bundles, reads those.

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Low resolution because telemetry already supplies the text on screen (prompts,
// tool names, paths).
/** The model, frame rate and resolution production observes with. */
export const DEFAULT_RECORDING_OBSERVATION_TUNING: RecordingObservationTuning =
  {
    modelId: MODEL_RECORDING_OBSERVATION,
    fps: RECORDING_OBSERVATION_FPS,
    mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
  };

/** Gemini's media resolution for each resolution calibration can ask for. */
export const RECORDING_OBSERVATION_RESOLUTIONS: Record<
  RecordingObservationResolution,
  MediaResolution
> = {
  [RecordingObservationResolution.Low]: MediaResolution.MEDIA_RESOLUTION_LOW,
  [RecordingObservationResolution.Medium]:
    MediaResolution.MEDIA_RESOLUTION_MEDIUM,
  [RecordingObservationResolution.High]: MediaResolution.MEDIA_RESOLUTION_HIGH,
};
