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
