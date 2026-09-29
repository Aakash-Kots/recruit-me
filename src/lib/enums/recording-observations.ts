// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: decision points are rebuilt from telemetry on every read and stored
// only inside observation jsonb, never in a column of their own.
/** What asked the candidate for a decision: an edit prompt, another tool's prompt, or a finished turn. */
export enum DecisionPointSource {
  Edit = "edit",
  Permission = "permission",
  PostTurnReview = "post_turn_review",
}

/** How telemetry says a permission prompt was answered. */
export enum DecisionPointOutcome {
  Ran = "ran",
  Applied = "applied",
  Modified = "modified",
  Rejected = "rejected",
  Failed = "failed",
  Denied = "denied",
  Unresolved = "unresolved",
}
