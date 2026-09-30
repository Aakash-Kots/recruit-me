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

// TS-only: derived from a run's events for the live progress stream, never stored.
/** Where a code review stands, as the org dashboard shows it live. */
export enum CodeReviewProgressPhase {
  Queued = "queued",
  WaitingForCapacity = "waiting_for_capacity",
  Starting = "starting",
  Reviewing = "reviewing",
  /** The reviewer's answer passed its own check; the server has yet to verify and store it. */
  Finishing = "finishing",
}

// TS-only: picks the icon one live activity line draws with.
/** What one line of a code review's live activity describes. */
export enum CodeReviewActivityKind {
  Setup = "setup",
  Read = "read",
  Search = "search",
  Tool = "tool",
  Warning = "warning",
  Check = "check",
  Result = "result",
}

/** The events of a code review's live progress stream. */
export enum CodeReviewProgressStreamEvent {
  /** The run's latest view, sent each time it changes. */
  Progress = "progress",
  /** The run left pending/running or was re-run, so the page should re-read it. */
  Settled = "settled",
}

// TS-only: the client's state for one code review's progress stream.
/** Whether a code review's live progress stream is open, finished, or lost. */
export enum CodeReviewProgressStreamState {
  Open = "open",
  Settled = "settled",
  Stalled = "stalled",
}
