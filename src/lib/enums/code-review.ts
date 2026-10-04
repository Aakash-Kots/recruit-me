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

// TS-only: carried in a `turn_started` event's jsonb payload.
/** Why the runner sent the reviewer a turn. */
export enum CodeReviewTurnKind {
  /** The opening review prompt. */
  Answer = "answer",
  /** A tools-off follow-up after a turn ended without a usable answer. */
  AnswerNow = "answer_now",
  /** A retry after the answer's citations or shape failed the check. */
  Retry = "retry",
}

// TS-only: carried in a `tool_call` event's jsonb payload. Tool names are folded
// into these so nothing the model named reaches the dashboard verbatim.
/** What kind of tool the reviewer called. */
export enum CodeReviewToolKind {
  Read = "read",
  Search = "search",
  Other = "other",
}

// TS-only: carried in a `tool_call` event's jsonb payload.
/** How one reviewer tool call ended. */
export enum CodeReviewToolCallStatus {
  Completed = "completed",
  Failed = "failed",
}
