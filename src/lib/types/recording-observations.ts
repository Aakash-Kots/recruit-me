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
} from "@/lib/enums/recording-observations";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type { RecordingCommitView } from "@/lib/types/assessment-recordings";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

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
  /** The first segment's id, stable across re-runs. */
  key: string;
  ordinal: number;
  startedAt: Date;
  endedAt: Date;
  clips: RecordingObservationClip[];
};

/** One agent session as decision points read it: sub-agents answer to their parent. */
export type RecordingObservationAgentSession = {
  id: string;
  parentAgentSessionId: string | null;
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

/** Everything windows, decision points and context blocks are built from, for one assessment. */
export type RecordingObservationTelemetry = {
  brief: RecordingObservationBrief;
  segments: RecordingObservationSegment[];
  events: ReasoningSliceEvent[];
  agentSessions: RecordingObservationAgentSession[];
  codeEdits: RecordingObservationCodeEdit[];
  commits: RecordingCommitView[];
};

/** The windows an observation run reads, after the cap, with every decision point. */
export type RecordingObservationPlan = {
  telemetry: RecordingObservationTelemetry;
  windows: RecordingObservationWindow[];
  decisionPoints: DecisionPoint[];
  omittedWindowCount: number;
};

/** The windows kept under the cap, in order, and how many were dropped. */
export type RecordingObservationWindowSelection = {
  windows: RecordingObservationWindow[];
  omittedWindowCount: number;
};

/** One window's bounds as JSON-safe values, with ISO times. */
export type RecordingObservationWindowBounds = {
  key: string;
  ordinal: number;
  startedAt: string;
  endedAt: string;
  decisionPointCount: number;
};

/** The windows a run observes, how many the cap dropped, and the watermark every window reads under. */
export type RecordingObservationWindowList = {
  windows: RecordingObservationWindowBounds[];
  omittedWindowCount: number;
  /** ISO; rows recorded at or after it are never read, so D keys can't shift between steps. */
  recordedBefore: string;
};

/** One window ready for its observation call: its clips, its decision points, and its context text. */
export type RecordingObservationWindowContext = {
  window: RecordingObservationWindow;
  decisionPoints: DecisionPoint[];
  contextText: string;
};
