import type {
  AssessmentRecordingConsentVersion,
  DisplayMonitorTypeSurfaces,
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";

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

/** Input to judging whether an assessment still accepts recording uploads. */
export type IsRecordingUploadWindowOpenInput = {
  assessmentStatus: AssessmentStatus;
  submittedAt: Date | null;
  now: Date;
};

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

/** Everything a player needs for one kind of recording on one assessment. */
export type AssessmentRecordingPlayback = {
  kind: AssessmentRecordingKind;
  /** The clock the coverage is measured against. */
  clockWindow: RecordingSpan;
  takes: RecordingPlaybackTake[];
  screenSegments: RecordingPlaybackSegment[];
  cameraSegments: RecordingPlaybackSegment[];
  urls: RecordingSegmentUrls;
  coverage: RecordingCoverage;
};

/** A labelled instant the player pins to its timeline. */
export type RecordingMarker = {
  at: Date;
  label: string;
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

