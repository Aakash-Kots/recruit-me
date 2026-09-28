// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_follow_up_status` pgEnum in schema.ts.
/** Where a recorded follow-up stands: waiting to begin, being recorded, done, or closed unrecorded. */
export enum AssessmentFollowUpStatus {
  Pending = "pending",
  InProgress = "in_progress",
  Completed = "completed",
  Expired = "expired",
}

// Numeric because `assessment.follow_up_disclosure_version` is an integer column.
/** Which version of the follow-up disclosure an assessment was accepted under. */
export enum AssessmentFollowUpDisclosureVersion {
  V1 = 1,
}

// TS-only: what a follow-up email job did, never stored.
/** Whether a follow-up email went out, and if not, why. */
export enum AssessmentFollowUpEmailOutcome {
  Sent = "sent",
  /** The follow-up has moved on, so the email no longer applies. */
  NotPending = "not_pending",
  /** The provider refused it or email is not configured; retrying cannot help. */
  Undeliverable = "undeliverable",
}

// TS-only: derived from the answer markers, never stored.
/** Whether the candidate has reached a follow-up question, which decides if its prompt is sent. */
export enum FollowUpQuestionState {
  Reached = "reached",
  Upcoming = "upcoming",
}

// TS-only: derived on the client from the follow-up, the recorder, and the clock.
/** Which screen the candidate follow-up workbench shows over its panes. */
export enum FollowUpSessionPhase {
  /** Sharing the camera, mic and tab, to start the take or resume it. */
  Preflight = "preflight",
  Live = "live",
  /** Ending the take, saving its last segments, and completing the follow-up. */
  Finishing = "finishing",
  TimeUp = "time_up",
}

/** Which view the follow-up workbench's left sidebar shows. */
export enum FollowUpSidebarView {
  Explorer = "explorer",
  Changes = "changes",
}

// TS-only: derived from the stored diff key and the follow-up's status.
/** Whether a follow-up's edits can be shown, are still being saved, or were lost. */
export enum FollowUpEditsState {
  Captured = "captured",
  /** The follow-up is open, or closed so recently its edits may still be saving. */
  Pending = "pending",
  /** Closed with nothing saved: the capture failed or the take never began. */
  Missing = "missing",
}

// TS-only: parsed from the stored unified patch.
/** What one line of a follow-up's edit diff does to the file. */
export enum FollowUpDiffLineKind {
  Added = "added",
  Removed = "removed",
  Context = "context",
}

/** Where the follow-up pre-flight stands in asking for the camera, mic and screen. */
export enum FollowUpPreflightStatus {
  Idle = "idle",
  RequestingDevices = "requesting_devices",
  DevicesDenied = "devices_denied",
  RequestingScreen = "requesting_screen",
  /** A window, or a tab other than this one, was shared. */
  WrongSurface = "wrong_surface",
  ScreenDenied = "screen_denied",
  Live = "live",
}
