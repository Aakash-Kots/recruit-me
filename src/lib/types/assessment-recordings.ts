import type {
  AssessmentRecordingConsentVersion,
  DisplayMonitorTypeSurfaces,
  DisplaySelfBrowserSurface,
  DisplaySurface,
  DisplaySurfaceSwitching,
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecorderStatus,
  RecordingGapReason,
  RecordingMarkerKind,
} from "@/lib/enums/assessment-recordings";
import type { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import type {
  AssessmentAnswerCardVariant,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { IncidentOutcome } from "@/lib/enums/eval-incidents";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";
import type { AssessmentSectionPill } from "@/lib/types/assessments";
import type { WorkingWithAiPrompt } from "@/lib/types/capture-query";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One version of what a candidate agrees to when a timed assessment records them. */
export type AssessmentRecordingConsent = {
  version: AssessmentRecordingConsentVersion;
  points: readonly string[];
};

/** A stretch of the assessment clock, on the server's clock. */
export type RecordingSpan = {
  startedAt: Date;
  endedAt: Date;
};

/** How much of a clock window the recording covers, and where it does not. */
export type RecordingCoverage = {
  windowMs: number;
  coveredMs: number;
  /** Covered share of the window, 0 to 1; 0 for an empty window. */
  coverageRatio: number;
  gaps: RecordingSpan[];
};

/** The start, end, and deadline of the stretch one kind of recording covers; null before it begins. */
export type RecordingClock = {
  startedAt: Date | null;
  submittedAt: Date | null;
  dueAt: Date | null;
};

/** Input to resolving the stretch of the assessment clock a recording is measured against. */
export type ResolveRecordingClockWindowInput = RecordingClock & {
  now: Date;
};

/** Input to picking the first recording mime type a browser supports. */
export type PickRecordingMimeTypeInput = {
  candidates: readonly string[];
  isTypeSupported: (mimeType: string) => boolean;
};

/** Input to resolving a recording's coverage of its clock window. */
export type ResolveRecordingCoverageInput = {
  clockWindow: RecordingSpan;
  spans: readonly RecordingSpan[];
};

/** Input to judging whether a work-session take still accepts uploads. */
export type WorkSessionUploadWindowInput = {
  kind: AssessmentRecordingKind.WorkSession;
  assessmentStatus: AssessmentStatus;
  submittedAt: Date | null;
  now: Date;
};

/** Input to judging whether a follow-up take still accepts uploads. */
export type FollowUpUploadWindowInput = {
  kind: AssessmentRecordingKind.FollowUp;
  /** Null when the assessment has no follow-up opened. */
  followUpStatus: AssessmentFollowUpStatus | null;
  /** When a finished follow-up closed; null while it is open. */
  closedAt: Date | null;
  now: Date;
};

/** Input to judging whether a take of either kind still accepts recording uploads. */
export type IsRecordingUploadWindowOpenInput =
  | WorkSessionUploadWindowInput
  | FollowUpUploadWindowInput;

/** Input to finding the segment that plays at an instant of the recording clock. */
export type ResolveRecordingSeekInput = {
  segments: readonly RecordingSpan[];
  atMs: number;
};

/** Which segment plays at a sought instant, and how far into it. */
export type RecordingSeekTarget = {
  segmentIndex: number;
  offsetMs: number;
};

/** A newly started take. */
export type BegunAssessmentRecording = {
  recordingId: string;
  startedAt: Date;
};

/** The segment row a minted upload URL belongs to, and the URL itself. */
export type RecordingSegmentUploadTicket = {
  segmentId: string;
  uploadUrl: string;
};

/** Signed playback URLs keyed by segment id, and the instant they stop working. */
export type RecordingSegmentUrls = {
  signedUrls: Record<string, string>;
  expiresAt: Date;
};

/** One take as the player shows it. */
export type RecordingPlaybackTake = {
  id: string;
  status: AssessmentRecordingStatus;
  startedAt: Date;
  endedAt: Date | null;
  endReason: AssessmentRecordingEndReason | null;
};

/** One uploaded segment as the player plays it. */
export type RecordingPlaybackSegment = {
  id: string;
  recordingId: string;
  stream: AssessmentRecordingStream;
  startedAt: Date;
  endedAt: Date;
  mimeType: string;
};

/** One gap as the coverage stamp stores it in jsonb, with ISO instants. */
export type StampedRecordingGap = {
  startedAt: string;
  endedAt: string;
  reason: RecordingGapReason;
};

/** Candidate prompts and landed agent edits that happened while nothing was recording. */
export type UnrecordedAgentActivity = {
  promptCount: number;
  editCount: number;
};

/** A recording's coverage as stamped once its upload window closed. */
export type RecordingCoverageStamp = {
  gaps: RecordingGapView[];
  /** Null until the session record is ready, and on any recording but the work session's. */
  unrecordedActivity: UnrecordedAgentActivity | null;
  finalizedAt: Date;
  /** When retention deleted the footage; null while it can still be replayed. */
  footageDeletedAt: Date | null;
};

/** Everything a player needs for one kind of recording on one assessment. */
export type AssessmentRecordingPlayback = {
  kind: AssessmentRecordingKind;
  /** The clock the coverage is measured against. */
  clockWindow: RecordingSpan;
  takes: RecordingPlaybackTake[];
  screenSegments: RecordingPlaybackSegment[];
  cameraSegments: RecordingPlaybackSegment[];
  urls: RecordingSegmentUrls;
  /** The stamped coverage once finalized, and the live reading before then. */
  coverage: RecordingCoverage;
  /** Null until the upload window has closed and the recording is finalized. */
  stamp: RecordingCoverageStamp | null;
};

/** What finalizing one assessment's recording did, as counts. */
export type FinalizedAssessmentRecording = {
  closedTakeCount: number;
  droppedSegmentCount: number;
  coverageRatio: number;
};

/** What deleting one assessment's expired footage removed, as counts. */
export type PurgedRecordingFootage = {
  removedObjectCount: number;
};

/** What one sweep for recording folders without an assessment removed, as counts. */
export type SweptOrphanedRecordingFootage = {
  orphanedAssessmentCount: number;
  removedObjectCount: number;
};

/** Moves a recording player's playhead to an instant, in epoch milliseconds. */
export type RecordingSeek = (atMs: number) => void;

/** A labelled instant the player pins to its timeline. */
export type RecordingMarker = {
  kind: RecordingMarkerKind;
  at: Date;
  label: string;
  /** An incident's worst counted outcome, which colours it; null on every other kind. */
  outcome: IncidentOutcome | null;
};

/** Input to placing an instant on a recording's clock window. */
export type PositionOnRecordingClockInput = {
  clockWindow: RecordingSpan;
  atMs: number;
};

/** One gap in a recording, with why it is there. */
export type RecordingGapView = {
  startedAt: Date;
  endedAt: Date;
  durationMs: number;
  reason: RecordingGapReason;
};

/** Input to explaining each gap in a recording from the takes around it. */
export type ListRecordingGapsInput = {
  gaps: readonly RecordingSpan[];
  /** Every take of the recording, sorted by start. */
  takes: readonly RecordingPlaybackTake[];
  clockWindow: RecordingSpan;
  isUploadWindowOpen: boolean;
};

/** One counted candidate commit as the recording timeline marks it. */
export type RecordingCommitView = {
  sha: string;
  summary: string;
  committedAt: Date;
};

/** Input to building the recording timeline's markers from commits and prompts. */
export type BuildRecordingMarkersInput = {
  commits: readonly RecordingCommitView[];
  prompts: readonly Pick<WorkingWithAiPrompt, "startedAt" | "text">[];
  /** Steering's incidents, empty when it hasn't completed. */
  incidents: readonly EvalIncidentView[];
  clockWindow: RecordingSpan;
};

/** The recording card's answer: a waiting line, or the coverage it can report. */
export type RecordingCoverageReading =
  | {
      variant: AssessmentAnswerCardVariant.Pending;
      pill: AssessmentSectionPill;
      note: string;
    }
  | {
      variant: AssessmentAnswerCardVariant.Content;
      pill: AssessmentSectionPill;
      answer: string;
      /** Covered share of the clock as a whole percentage, floored. */
      percent: number;
      clockWindow: RecordingSpan;
      recordedMs: number;
      windowMs: number;
      /** Gaps a reviewer should know about; the trailing stretch still uploading is not one. */
      gapCount: number;
      isStillUploading: boolean;
      /** When retention deleted the footage, leaving only the stamped coverage. */
      footageDeletedAt: Date | null;
      /** Null until finalized and the session record is ready. */
      unrecordedActivity: UnrecordedAgentActivity | null;
    };

/** Input to describing a recording's coverage for the answer card. */
export type DescribeRecordingCoverageInput = {
  status: AssessmentStatus;
  /** When the candidate pressed Start; null before they did. */
  startedAt: Date | null;
  /** Null when nothing was loaded because the attempt never started. */
  playback: AssessmentRecordingPlayback | null;
  gaps: readonly RecordingGapView[];
  isUploadWindowOpen: boolean;
};

/** Input to reading a work-session recording for its answer card and sheet. */
export type ReadWorkSessionRecordingInput = {
  status: AssessmentStatus;
  /** When the candidate pressed Start; null before they did. */
  startedAt: Date | null;
  /** When the work was collected; the upload grace runs from here. */
  submittedAt: Date | null;
  /** Null when nothing was loaded because the attempt never started. */
  recording: AssessmentRecordingPlayback | null;
  now: Date;
};

/** A work-session recording's explained gaps and the card's reading of its coverage. */
export type WorkSessionRecordingReading = {
  gaps: readonly RecordingGapView[];
  reading: RecordingCoverageReading;
};

/** What a browser offers for capture and recording, read once before Start. */
export type ResolveRecordingSupportInput = {
  hasDisplayMedia: boolean;
  hasUserMedia: boolean;
  hasIndexedDb: boolean;
  /** Null when MediaRecorder is missing or records none of the candidates. */
  mimeType: string | null;
  userAgent: string;
  maxTouchPoints: number;
};

// lib.dom does not yet know `monitorTypeSurfaces`, which Chromium reads.
/** A `getDisplayMedia` request that can keep whole screens in the picker. */
export type DisplayMediaRequest = DisplayMediaStreamOptions & {
  monitorTypeSurfaces: DisplayMonitorTypeSurfaces;
};

// lib.dom knows `preferCurrentTab` but not the other two; Chromium reads them
// and other browsers ignore them.
/** A `getDisplayMedia` request that steers the picker to the capturing tab. */
export type CurrentTabDisplayMediaRequest = DisplayMediaRequest & {
  preferCurrentTab: boolean;
  selfBrowserSurface: DisplaySelfBrowserSurface;
  surfaceSwitching: DisplaySurfaceSwitching;
};

// Chromium's Capture Handle API, which lib.dom does not declare; both members
// are optional because every other browser lacks them.
/** `navigator.mediaDevices` where the page can tag itself for a capturer to recognise. */
export type CaptureHandleMediaDevices = MediaDevices & {
  setCaptureHandleConfig?: (config: CaptureHandleConfig) => void;
};

/** The tag a page publishes to whoever captures it. */
export type CaptureHandleConfig = {
  handle: string;
  permittedOrigins: string[];
};

/** A captured video track that can report the tag its captured page published. */
export type CaptureHandleTrack = MediaStreamTrack & {
  getCaptureHandle?: () => CaptureHandle | null;
};

/** The tag a captured page published, as its capturer reads it. */
export type CaptureHandle = {
  handle: string;
};

/** Input to judging whether a share's reported surface is one the recording accepts. */
export type IsAcceptedDisplaySurfaceInput = {
  /** Undefined where the browser does not report it. */
  surface: string | undefined;
  accepted: readonly DisplaySurface[];
};

/** Input to deciding whether an in-progress attempt must resume its recording, and why. */
export type ResolveRecordingResumeReasonInput = {
  assessmentStatus: AssessmentStatus;
  isRecordingRequired: boolean;
  recorderStatus: RecorderStatus;
  lastEndReason: AssessmentRecordingEndReason | null;
};

/** A finished segment waiting in IndexedDB until its upload is confirmed. */
export type BufferedRecordingSegment = {
  assessmentId: string;
  recordingId: string;
  stream: AssessmentRecordingStream;
  ordinal: number;
  mimeType: string;
  startedAt: Date;
  endedAt: Date;
  blob: Blob;
};

/** Whether a take began capturing, and if not, what to tell the candidate. */
export type RecorderStartResult = { ok: true } | { ok: false; message: string };

/** What the segmented recorder hook hands its caller. */
export type SegmentedRecorder = {
  status: RecorderStatus;
  recordingId: string | null;
  /** When the live take began, on the server's clock; null between takes. */
  takeStartedAt: Date | null;
  /** Why the last take ended; null before the first one ends. */
  lastEndReason: AssessmentRecordingEndReason | null;
  pendingUploadCount: number;
  start: () => Promise<RecorderStartResult>;
  stop: (endReason: EndAssessmentRecordingInput["endReason"]) => Promise<void>;
  flush: () => Promise<void>;
};

// One context for the whole call: the mic feeds it now, and the call engine
// connects the caller's playback to the same destination.
/** The Web Audio graph whose output is the audio track a recording keeps. */
export type CallAudioMix = {
  context: AudioContext;
  destination: MediaStreamAudioDestinationNode;
};
