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
  /** Still capturing when the upload window closed after collection. */
  UploadWindowClosed = "upload_window_closed",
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
  /** Adds that an AI model provided by Google analyses the recording. */
  V2 = 2,
}

/** Where the browser's segmented recorder stands. */
export enum RecorderStatus {
  Idle = "idle",
  Recording = "recording",
  Stopping = "stopping",
  /** The take was cut short by a stopped share or a lost device, and needs resuming. */
  Interrupted = "interrupted",
  /** The take ended cleanly, at submission or time-up. */
  Finished = "finished",
  Failed = "failed",
}

/** Whether the recording setup screen starts the clock or resumes a take mid-session. */
export enum RecordingSetupMode {
  Start = "start",
  Resume = "resume",
}

/** Whether this browser, on this device, can record an assessment. */
export enum RecordingSupport {
  Supported = "supported",
  /** A phone or tablet, which cannot share a whole screen. */
  Mobile = "mobile",
  /** A desktop browser missing screen capture, mic capture, or a recordable format. */
  UnsupportedBrowser = "unsupported_browser",
}

/** Where the candidate stands in sharing their screen and mic before Start. */
export enum RecordingPreflightStatus {
  Idle = "idle",
  RequestingScreen = "requesting_screen",
  /** They shared a window or a tab rather than the entire screen. */
  WrongSurface = "wrong_surface",
  ScreenDenied = "screen_denied",
  /** The screen is shared; the mic has not been asked for yet. */
  ScreenShared = "screen_shared",
  RequestingMic = "requesting_mic",
  MicDenied = "mic_denied",
  Live = "live",
}

/** Where one capture the recording needs, the screen or the mic, stands before Start. */
export enum RecordingRequirementState {
  Waiting = "waiting",
  /** The browser's prompt for it is open. */
  Requesting = "requesting",
  Ready = "ready",
  Blocked = "blocked",
}

/** The browser's `Notification.permission` for this site. */
export enum NotificationPermissionState {
  Default = "default",
  Granted = "granted",
  Denied = "denied",
}

/** The `displaySurface` a screen share reports: an entire monitor, or a browser tab. */
export enum DisplaySurface {
  Monitor = "monitor",
  Browser = "browser",
}

/** The `monitorTypeSurfaces` value that keeps whole screens in the share picker. */
export enum DisplayMonitorTypeSurfaces {
  Include = "include",
}

/** The `selfBrowserSurface` value that offers the capturing tab itself in the share picker. */
export enum DisplaySelfBrowserSurface {
  Include = "include",
}

/** The `surfaceSwitching` value that hides the picker's "share this tab instead" button. */
export enum DisplaySurfaceSwitching {
  Exclude = "exclude",
}

/** How the recording player lays out its streams. */
export enum RecordingPlayerMode {
  Screen = "screen",
  ScreenWithCamera = "screen_with_camera",
}

/** Which stream fills the recording player, with the other as a picture-in-picture. */
export enum RecordingPlayerLayout {
  ScreenMain = "screen_main",
  CameraMain = "camera_main",
}

/** The speeds the recording player offers, as `playbackRate` values. */
export enum RecordingPlaybackSpeed {
  Normal = "1",
  OneAndHalf = "1.5",
  Double = "2",
  Quadruple = "4",
}

// TS-only: which source a timeline marker came from, so the player can tell them apart.
/** What a marker on the recording timeline stands for. */
export enum RecordingMarkerKind {
  Commit = "commit",
  Prompt = "prompt",
  /** Where the candidate moved onto a follow-up question. */
  Question = "question",
  /** Where a Steering incident began. */
  Incident = "incident",
}

// Mirrors the `recording_gap_reason` pgEnum in schema.ts; also kept inside the coverage stamp's jsonb.
/** Why a stretch of the assessment clock has no recording, as a reviewer is told. */
export enum RecordingGapReason {
  /** No take had begun yet. */
  BeforeFirstTake = "before_first_take",
  ShareStopped = "share_stopped",
  DeviceLost = "device_lost",
  PageClosed = "page_closed",
  /** A take was running, or ended cleanly, but its segments never landed. */
  NotUploaded = "not_uploaded",
  /** The trailing stretch, while the upload window is still open. */
  StillUploading = "still_uploading",
}
