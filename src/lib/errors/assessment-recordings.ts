import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No recording or segment with that id belongs to this candidate's assessment. */
export class AssessmentRecordingNotFoundError extends AppError {
  constructor(message = "Recording not found") {
    super("ASSESSMENT_RECORDING_NOT_FOUND", message);
  }
}

// Recording opens with the clock and closes a grace period after submission,
// so segments buffered at time-up can still land.
/** The assessment is outside the window in which it may record or upload. */
export class AssessmentRecordingWindowClosedError extends AppError {
  constructor(message = "This assessment is no longer accepting recordings") {
    super("ASSESSMENT_RECORDING_WINDOW_CLOSED", message);
  }
}

/** That kind of recording cannot be started on this assessment yet. */
export class AssessmentRecordingKindUnsupportedError extends AppError {
  constructor(message = "This kind of recording is not available yet") {
    super("ASSESSMENT_RECORDING_KIND_UNSUPPORTED", message);
  }
}

// Checked at accept against the flag pinned at issue, and again before a take
// starts, so nothing records a candidate who has not agreed to it.
/** The assessment records its work session and the candidate has not consented. */
export class AssessmentRecordingConsentRequiredError extends AppError {
  constructor(message = "Agree to the screen and audio recording before continuing") {
    super("ASSESSMENT_RECORDING_CONSENT_REQUIRED", message);
  }
}

// Start is refused on a recording attempt until a take is capturing, so the
// clock never runs on a stretch nothing records.
/** The assessment records its work session and no take is capturing yet. */
export class AssessmentRecordingNotLiveError extends AppError {
  constructor(message = "Share your entire screen and microphone before you start") {
    super("ASSESSMENT_RECORDING_NOT_LIVE", message);
  }
}

/** The assessment has started as many takes as it is allowed. */
export class AssessmentRecordingTakeLimitError extends AppError {
  constructor(message = "This assessment cannot start another recording") {
    super("ASSESSMENT_RECORDING_TAKE_LIMIT", message);
  }
}

/** The segment's type, size, position, or time span is not one the server accepts. */
export class AssessmentRecordingSegmentRejectedError extends AppError {
  constructor(message = "That recording segment was refused") {
    super("ASSESSMENT_RECORDING_SEGMENT_REJECTED", message);
  }
}

/** The stored segment is empty or larger than the segment limit. */
export class AssessmentRecordingSegmentIncompleteError extends AppError {
  constructor(message = "That recording segment did not finish uploading") {
    super("ASSESSMENT_RECORDING_SEGMENT_INCOMPLETE", message);
  }
}

// Finalizing while segments may still land would drop footage the candidate
// is entitled to upload, so the job waits and retries instead.
/** The assessment still accepts recording uploads, so its recording cannot be finalized yet. */
export class AssessmentRecordingUploadWindowOpenError extends AppError {
  constructor(message = "This recording is still accepting uploads") {
    super("ASSESSMENT_RECORDING_UPLOAD_WINDOW_OPEN", message);
  }
}
