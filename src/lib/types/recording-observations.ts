import type { MediaResolution } from "@google/genai";
import type { z } from "zod/v4";
import type { LlmCallStage } from "@/lib/enums/ai";
import type {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import type { CodeEditStatus } from "@/lib/enums/harness";
import type {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  ObservedDecisionOutcome,
  RecordingObservationWindowOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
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

/** The window cut, frame rate and resolution one observation run uses. */
export type RecordingObservationTuning = {
  /** Consecutive screen segments per window. */
  windowSegments: number;
  /** Frames per second Gemini samples from each clip. */
  fps: number;
  mediaResolution: MediaResolution;
};

/** The text and clips for one schema-validated Gemini video call. */
export type VideoCompletionInput<TResult> = {
  stage: LlmCallStage;
  systemPrompt: string;
  /** Everything the model reads before the clips: brief, telemetry, decision points. */
  contextText: string;
  clips: UploadedWindowClip[];
  schema: z.ZodType<TResult>;
  /** Production's frame rate and resolution unless calibration overrides them. */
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

/** Consecutive screen segments inside one take, sent together in one observation call. */
export type RecordingObservationWindow = {
  /** `W<n>`, numbered in time order; the same record always cuts the same keys. */
  key: string;
  ordinal: number;
  startedAt: Date;
  endedAt: Date;
  clips: RecordingObservationClip[];
};

/** One agent tool edit from the ledger, as decision points and the context block read it. */
export type RecordingObservationCodeEdit = {
  id: string;
  agentSessionId: string | null;
  toolName: string | null;
  path: string;
  status: CodeEditStatus;
  proposedAt: Date | null;
  resolvedAt: Date | null;
};

/** The brief as each window's context shows it. */
export type RecordingObservationBrief = {
  title: string;
  body: string;
};

type DecisionPointBase = {
  /** `D<n>`, unique within the run and numbered before the window cap. */
  key: string;
  windowKey: string;
  agentSessionId: string;
  askedAt: Date;
  /** When telemetry says it was answered; null when nothing answered it. */
  answeredAt: Date | null;
  /** `answeredAt − askedAt` from telemetry, never from the model. */
  latencyMs: number | null;
  /** The answer, or the window's end when the answer falls past it or never came. */
  visibleUntil: Date;
  /** The answer falls past the window's end, or never came. */
  truncated: boolean;
};

/** A permission prompt the candidate answered, for an edit or any other tool. */
export type PromptDecisionPoint = DecisionPointBase & {
  source: DecisionPointSource.Edit | DecisionPointSource.Permission;
  toolName: string;
  path: string | null;
  outcome: DecisionPointOutcome;
};

/** A turn that applied edits: the stretch until the candidate prompted again. */
export type PostTurnReviewDecisionPoint = DecisionPointBase & {
  source: DecisionPointSource.PostTurnReview;
  appliedEditCount: number;
  /** The first few distinct paths the turn edited. */
  paths: string[];
};

/** A moment telemetry says the agent needed the candidate. */
export type DecisionPoint = PromptDecisionPoint | PostTurnReviewDecisionPoint;

/** One window ready for its observation call: its clips, its decision points, and its context text. */
export type RecordingObservationWindowContext = {
  window: RecordingObservationWindow;
  decisionPoints: DecisionPoint[];
  contextText: string;
};

/** One stretch of a window's footage with a single app and activity, on the wall clock. */
export type StoredObservationStep = {
  /** `O:<windowOrdinal>.<n>`, the key a judge cites. */
  key: string;
  startedAt: string;
  endedAt: string;
  app: ObservedApp;
  activity: ObservedActivity;
  description: string;
};

/** The system turn and context text one window's observation call sends ahead of its clips. */
export type WindowObservationRequest = {
  systemPrompt: string;
  contextText: string;
};

/** One decision point with what the footage showed of it, carrying its telemetry so rows stand alone. */
export type StoredObservedDecision = {
  /** `O:<windowOrdinal>.<n>`. */
  key: string;
  /** The `D<n>` key telemetry numbered it with. */
  decisionKey: string;
  source: DecisionPointSource;
  askedAt: string;
  answeredAt: string | null;
  latencyMs: number | null;
  /** The answer falls past the window's end, or never came. */
  truncated: boolean;
  /** How telemetry says a prompt was answered; null for a post-turn review. */
  telemetryOutcome: DecisionPointOutcome | null;
  /** The prompted tool; null for a post-turn review. */
  toolName: string | null;
  paths: string[];
  /** Null when the model never answered for it: unobserved, never `none`. */
  reviewDepth: ReviewDepth | null;
  outcome: ObservedDecisionOutcome;
  /** What was on screen between asked and answered; null when unobserved. */
  onScreen: string | null;
};

/** An agent interaction seen on screen that no hook reported. */
export type StoredUnhookedAgentMoment = {
  key: string;
  at: string;
  tool: string;
  reviewDepth: ReviewDepth;
  description: string;
};

/** A timed note: something said aloud that explains a decision, or a notable moment. */
export type StoredObservationNote = {
  key: string;
  at: string;
  note: string;
};

/** One window's normalised observation, JSON-safe, with wall-clock times and `O:` keys. */
export type StoredWindowObservation = {
  windowKey: string;
  windowOrdinal: number;
  startedAt: string;
  endedAt: string;
  promptVersion: number;
  visibility: ObservationVisibility;
  steps: StoredObservationStep[];
  decisions: StoredObservedDecision[];
  unhookedAgentMoments: StoredUnhookedAgentMoment[];
  saidAloud: StoredObservationNote[];
  notable: StoredObservationNote[];
};

/** What observing one window returned; usage is set whenever a call was billed. */
export type WindowObservationResult =
  | {
      outcome:
        | RecordingObservationWindowOutcome.Observed
        | RecordingObservationWindowOutcome.Unreadable;
      observation: StoredWindowObservation;
      modelId: string;
      usage: OpenRouterUsage;
    }
  | {
      outcome: RecordingObservationWindowOutcome.Failed;
      observation: null;
      modelId: null;
      usage: OpenRouterUsage | null;
    };

/** One citable `O:` moment of a stored observation: when it happened and what it was. */
export type RecordingObservationMoment = {
  key: string;
  at: Date;
  label: string;
};

/** One labelled decision and the observed decision nearest it, if any was close enough. */
export type RecordingCalibrationDecisionMatch = {
  expectedAt: string;
  expectedDepth: ReviewDepth;
  observed: StoredObservedDecision | null;
};

/** Review-depth agreement over labelled decisions; null when none matched. */
export type RecordingCalibrationDecisionAgreement = {
  /** Exact review-depth agreement over matched decisions. */
  depthAgreement: number | null;
  /** `none` vs `read|verified` agreement, over matched decisions labelled one or the other. */
  rubberStampAgreement: number | null;
};

/** How one fixture's observation compares with its labels. */
export type RecordingCalibrationScore =
  RecordingCalibrationDecisionAgreement & {
    decisions: RecordingCalibrationDecisionMatch[];
    /** Dominant-activity agreement over labelled minutes the footage covered. */
    activityAgreement: number | null;
  };
