// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_recording_kind` pgEnum in schema.ts.
/** What a recording captures: the timed work itself, or the follow-up interview after it. */
export enum AssessmentRecordingKind {
  WorkSession = "work_session",
  FollowUp = "follow_up",
}

// Mirrors the `assessment_recording_status` pgEnum in schema.ts.
/** Whether a take is still capturing or has ended. */
export enum AssessmentRecordingStatus {
  Recording = "recording",
  Ended = "ended",
}

// Mirrors the `assessment_recording_end_reason` pgEnum in schema.ts.
/** Why a take ended: a clean stop, or the interruption that cut it short. */
export enum AssessmentRecordingEndReason {
  Completed = "completed",
  ShareStopped = "share_stopped",
  DeviceLost = "device_lost",
  PageClosed = "page_closed",
}

// Mirrors the `assessment_recording_stream` pgEnum in schema.ts.
/** Which captured stream a segment belongs to. */
export enum AssessmentRecordingStream {
  Screen = "screen",
  Camera = "camera",
}

// Mirrors the `assessment_recording_segment_status` pgEnum in schema.ts.
/** Whether a segment's bytes have been uploaded and their size verified. */
export enum AssessmentRecordingSegmentStatus {
  Pending = "pending",
  Uploaded = "uploaded",
}

// Numeric because `assessment.recording_consent_version` is an integer column.
/** Which version of the recording consent a candidate agreed to at accept. */
export enum AssessmentRecordingConsentVersion {
  V1 = 1,
}

/** Where the browser's segmented recorder stands. */
export enum RecorderStatus {
  Idle = "idle",
  Recording = "recording",
  Stopping = "stopping",
  Failed = "failed",
}

/** How the recording player lays out its streams. */
export enum RecordingPlayerMode {
  Screen = "screen",
  ScreenWithCamera = "screen_with_camera",
}

/** The speeds the recording player offers, as `playbackRate` values. */
export enum RecordingPlaybackSpeed {
  Normal = "1",
  OneAndHalf = "1.5",
  Double = "2",
  Quadruple = "4",
}
