// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The capture consent a candidate agreed to when they connected a device; mirrors the `agentic_capture_consent_version` pgEnum. */
export enum AgenticCaptureConsentVersion {
  V1 = "v1",
}

// A backfill arrives included (the candidate ticked it in the CLI); a project
// first seen by live capture arrives pending for review on the page.
/** Whether a captured project's sessions are kept; mirrors the `agentic_capture_project_status` pgEnum. */
export enum AgenticCaptureProjectStatus {
  Pending = "pending",
  Included = "included",
  Excluded = "excluded",
}

/** How a captured session's first range arrived; mirrors the `agentic_capture_session_source` pgEnum. */
export enum AgenticCaptureSessionSource {
  Backfill = "backfill",
  Live = "live",
}
