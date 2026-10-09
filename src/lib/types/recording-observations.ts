import type { MediaResolution } from "@google/genai";
import type { z } from "zod/v4";
import type { LlmCallStage } from "@/lib/enums/ai";
import type {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type {
  ObservationVisibility,
  ObservedActivity,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingObservationSaidAloudValue,
  RecordingObservationStepValue,
  RecordingObservationUnhookedAgentValue,
} from "@/lib/types/capture";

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

/** The model, frame rate and resolution one observation run uses. */
export type RecordingObservationTuning = {
  /** The Gemini model slug, priced from `GEMINI_MODEL_PRICES`. */
  modelId: string;
  /** Frames per second Gemini samples from each clip. */
  fps: number;
  mediaResolution: MediaResolution;
};

/** The text and clips for one schema-validated Gemini video call. */
export type VideoCompletionInput<TResult> = {
  stage: LlmCallStage;
  systemPrompt: string;
  /** Everything the model reads before the clips: the brief and the window's capture rows. */
  contextText: string;
  clips: UploadedWindowClip[];
  schema: z.ZodType<TResult>;
  /** Production's model, frame rate and resolution unless calibration overrides them. */
  tuning?: RecordingObservationTuning;
};

/** A validated video answer, the model that served it, and what the call cost. */
export type VideoCompletionResult<TResult> = {
  data: TResult;
  modelId: string;
  usage: OpenRouterUsage;
};

/** One uploaded screen segment with the take it belongs to, as windows are cut from it. */
export type RecordingObservationSegment = ObservableRecordingSegment & {
  recordingId: string;
};

/** One segment as a window presents it: `Clip <index>`, counted from 1. */
export type RecordingObservationClip = {
  index: number;
  segmentId: string;
  storageKey: string;
  mimeType: string;
  startedAt: Date;
  endedAt: Date;
};

/** A model's clip-time citation: a `Clip <n>` index and an `mm:ss` offset into it. */
export type ClipTime = {
  clip: number;
  offset: string;
};

/** A clip-time citation and the clips it indexes into. */
export type ToWallClockMsInput = ClipTime & {
  clips: readonly RecordingObservationClip[];
};

/** Consecutive screen segments inside one take, sent together in one observation call. */
export type RecordingObservationWindow = {
  /** `W<n>`, numbered in time order; the same record always cuts the same keys. */
  key: string;
  ordinal: number;
  startedAt: Date;
  endedAt: Date;
  clips: RecordingObservationClip[];
};

/** The brief as each window's context shows it. */
export type RecordingObservationBrief = {
  title: string;
  body: string;
};

/** One window's context text, and the turn keys a step may cite from it. */
export type RecordingObservationWindowContext = {
  contextText: string;
  contextTurnKeys: string[];
};

/** The system turn and context text one window's observation call sends ahead of its clips. */
export type WindowObservationRequest = {
  systemPrompt: string;
  contextText: string;
};

/** What one stored observation item says, without the window row's shape. */
export type RecordingObservationItemValue =
  | RecordingObservationStepValue
  | RecordingObservationUnhookedAgentValue
  | RecordingObservationSaidAloudValue;

// ISO strings, not dates, because it crosses an Inngest step on its way to the write.
/** One step, unhooked AI moment or quote seen in a window, keyed `W<n>.<m>`. */
export type NormalizedObservationItem = {
  itemKey: string;
  rangeStart: string;
  /** The start again for a moment. */
  rangeEnd: string;
  /** The `E:` turn a step works on; null when none was named or the key wasn't in its context. */
  turnKey: string | null;
  /** The words, for something said aloud; null otherwise. */
  quote: string | null;
  value: RecordingObservationItemValue;
};

/** One window's observation ready to store: the window row's fields and its items. */
export type NormalizedWindowObservation = {
  windowKey: string;
  rangeStart: string;
  rangeEnd: string;
  outcome: RecordingObservationWindowOutcome;
  /** Null for a failed window, which the model never answered. */
  visibility: ObservationVisibility | null;
  segmentCount: number;
  /** Empty for an unreadable or failed window. */
  items: NormalizedObservationItem[];
};

/** What observing one window returned, the model that served it, and what it cost. */
export type WindowObservationResult = {
  observation: NormalizedWindowObservation;
  /** Null when no call returned a usable answer. */
  modelId: string | null;
  /** Null when no call was billed. */
  usage: OpenRouterUsage | null;
};

/** Active-vs-idle and per-activity agreement over labelled minutes the footage covered. */
export type RecordingCalibrationActivityScore = {
  activeAgreement: number | null;
  activityAgreement: number | null;
  /** Labelled minutes by labelled activity, then by the observed dominant activity. */
  confusion: Partial<
    Record<ObservedActivity, Partial<Record<ObservedActivity, number>>>
  >;
  scoredMinutes: number;
};

/** How many labelled moments were found within tolerance, and how many observed matched none. */
export type RecordingCalibrationMomentScore = {
  labelled: number;
  matched: number;
  recall: number | null;
  /** Observed moments no label matched. */
  falsePositives: number;
};

/** How one fixture's observations compare with its hand labels. */
export type RecordingCalibrationScore = RecordingCalibrationActivityScore & {
  unhookedAgent: RecordingCalibrationMomentScore;
  saidAloud: RecordingCalibrationMomentScore;
};

/** One labelled fixture as read from disk, named by its file. */
export type RecordingCalibrationFixtureFile = {
  name: string;
  fixture: RecordingCalibrationFixture;
};
