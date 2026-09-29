import type { z } from "zod/v4";
import type { LlmCallStage } from "@/lib/enums/ai";
import type {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One stored recording segment, as a window hands it to Gemini. */
export type ObservableRecordingSegment = {
  id: string;
  stream: AssessmentRecordingStream;
  status: AssessmentRecordingSegmentStatus;
  storageKey: string;
  mimeType: string;
  startedAt: Date;
  endedAt: Date;
};

/** One segment uploaded to the Gemini Files API, usable until its window's call returns. */
export type UploadedWindowClip = {
  segmentId: string;
  fileUri: string;
  mimeType: string;
  startedAt: Date;
  endedAt: Date;
};

/** The segments one window uploads. */
export type UploadWindowClipsInput = {
  segments: ObservableRecordingSegment[];
};

/** The text and clips for one schema-validated Gemini video call. */
export type VideoCompletionInput<TResult> = {
  stage: LlmCallStage;
  systemPrompt: string;
  /** Everything the model reads before the clips: brief, telemetry, decision points. */
  contextText: string;
  clips: UploadedWindowClip[];
  schema: z.ZodType<TResult>;
};

/** A validated video answer and what the call cost. */
export type VideoCompletionResult<TResult> = {
  data: TResult;
  usage: OpenRouterUsage;
};
