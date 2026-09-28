// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// TS-only: written to a slot's outcome.json, never stored as a column.
/** How one review slot ended, as the runner writes it to outcome.json. */
export enum CodeReviewSlotOutcome {
  Completed = "completed",
  NotReviewable = "not_reviewable",
  TimedOut = "timed_out",
  BudgetExhausted = "budget_exhausted",
  AgentFailed = "agent_failed",
}

// TS-only: decides which terminal writer a slot's result goes to.
/** What the server does with one slot's result: store a judgement, settle, or fail. */
export enum CodeReviewSlotVerdictKind {
  Judged = "judged",
  Settled = "settled",
  Failed = "failed",
}

// TS-only: read from CODE_QUALITY_REVIEW_ENGINE, never stored.
/** Which code-quality engine the worker registers; a rollout switch that C5 deletes. */
export enum CodeQualityReviewEngine {
  Structured = "structured",
  Agent = "agent",
}
