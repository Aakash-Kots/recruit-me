import type { Part } from "@google/genai";
import { RECORDING_OBSERVATION_FPS } from "@/lib/constants/recording-observations";
import type { UploadedWindowClip } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildWindowVideoPartsInput = {
  contextText: string;
  clips: UploadedWindowClip[];
  /** Frames per second Gemini samples; production's rate unless calibration overrides it. */
  fps?: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANSWER_INSTRUCTION = "Answer as JSON.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A label before every video, so the model can cite `Clip n @ mm:ss` and never
// attribute one clip's frames to another. Labels are UTC `HH:MM:SS`.
/** The window's context, then a label and a video part per clip, then the answer cue. */
export function buildWindowVideoParts({
  contextText,
  clips,
  fps = RECORDING_OBSERVATION_FPS,
}: BuildWindowVideoPartsInput): Part[] {
  const clipParts = clips.flatMap((clip, index): Part[] => [
    {
      text: `Clip ${index + 1} — ${clip.startedAt.toISOString().slice(11, 19)} to ${clip.endedAt.toISOString().slice(11, 19)} UTC`,
    },
    {
      fileData: { fileUri: clip.fileUri, mimeType: clip.mimeType },
      videoMetadata: { fps },
    },
  ]);

  return [{ text: contextText }, ...clipParts, { text: ANSWER_INSTRUCTION }];
}
