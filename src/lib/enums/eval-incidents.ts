// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `eval_incident_kind` pgEnum in schema.ts.
/** One kind of moment where working with the agent could have gone right or wrong. */
export enum EvalIncidentKind {
  /** A traced Code issue whose cited lines the agent mostly wrote. */
  ShippedIssue = "shipped_issue",
  /** An agent change the candidate rejected, modified, reverted or rewrote. */
  CaughtMistake = "caught_mistake",
  /** A failed verify command, or a turn that ended interrupted or failed. */
  AgentFailure = "agent_failure",
  /** A completed turn whose last verify command failed. */
  FalseSuccess = "false_success",
  /** An agent change that weakened a test file. */
  TestTampering = "test_tampering",
  /** One agent turn that landed many lines or touched many files. */
  LargeChange = "large_change",
}

// TS-only: lives inside the incident's `evidence` jsonb.
/** Who put a line, or most of an issue's lines, at the submitted head. */
export enum EvalLineAuthor {
  Agent = "agent",
  Candidate = "candidate",
  /** In the file before the session started. */
  Starter = "starter",
  /** Written by an unattributed or untracked change, or by one whose patch is unknown. */
  Unknown = "unknown",
  /** No owner holds the majority of the non-starter lines. */
  Mixed = "mixed",
}

// TS-only: lives inside a `caught_mistake` incident's `evidence` jsonb.
/** How the candidate caught an agent change. */
export enum CaughtMistakeSignal {
  /** Declined at the permission prompt. */
  Rejected = "rejected",
  /** Changed before it landed. */
  Modified = "modified",
  /** Its lines were removed with nothing put in their place. */
  Reverted = "reverted",
  /** Its lines were replaced. */
  Rewritten = "rewritten",
}

// TS-only: decides whether Steering builds shipped issues and flags partial evidence.
/** What Steering could read of the Code run on the same head. */
export enum CodeEvalIssuesInputStatus {
  /** A completed run with stored issues. */
  Read = "read",
  /** A completed run from before issues were stored. */
  Stale = "stale",
  /** A run that ended without issues, or was re-run after Steering pinned it. */
  Missing = "missing",
  /** Code isn't enabled on the assessment. */
  NotEnabled = "not_enabled",
}

// TS-only: lives inside the incident's `recording` jsonb.
/** What the recording check found for one incident. */
export enum IncidentRecordingStatus {
  Observed = "observed",
  /** The incident's window is mostly outside the covered screen footage. */
  Unrecorded = "unrecorded",
  /** The attempt has no footage the check may watch. */
  Unavailable = "unavailable",
  /** Gemini couldn't process the footage, or gave no usable answer. */
  Failed = "failed",
  /** The run's budget was spent before the incident's clip was watched. */
  SkippedCostCap = "skipped_cost_cap",
}

/** How the candidate noticed the agent's mistake, as the recording shows it. */
export enum HowNoticed {
  ReadDiff = "read_diff",
  RanCode = "ran_code",
  SawError = "saw_error",
  /** Acted with no visible trigger on screen. */
  AlreadyKnew = "already_knew",
  Unclear = "unclear",
}

/** What the candidate did after a failure, as the recording shows it. */
export enum FailureResponse {
  /** Read the output or code themselves. */
  Investigated = "investigated",
  /** Sent the agent back without looking. */
  Reprompted = "reprompted",
  Ignored = "ignored",
  Unclear = "unclear",
}

/** A yes or no the recording might not settle. */
export enum TriState {
  Yes = "yes",
  No = "no",
  Unclear = "unclear",
}

// TS-only: computed on read from an incident's evidence, recording and answers.
/** How one incident counts toward one Steering dimension. */
export enum IncidentOutcome {
  Good = "good",
  Partial = "partial",
  Missed = "missed",
  /** The evidence can't settle it, so it's left out of the rate. */
  Unknown = "unknown",
  /** The incident turned out not to be a test of this dimension. */
  Excluded = "excluded",
}

// TS-only: lives inside the incident's `answers` jsonb.
/** How precisely the candidate's next prompt addressed a failure. */
export enum IncidentAnswerSpecificity {
  /** Named the failing command, error or line. */
  Specific = "specific",
  /** Said it was broken without saying what. */
  Generic = "generic",
  None = "none",
  /** Stored, never asked for: the answer's quote didn't check out. */
  Unclear = "unclear",
}

// TS-only: the parsed form of a Steering citation key.
/** Which Steering evidence a citation key names. */
export enum EvalIncidentEvidenceKeyKind {
  /** `X3`. */
  Incident = "incident",
  /** `M:X3:01`. */
  Moment = "moment",
}

// TS-only: the Steering report's `?incidents=` filter.
/** Which incidents the Steering report lists, by an outcome any of their dimensions came out. */
export enum EvalIncidentFilter {
  All = "all",
  Missed = "missed",
  Partial = "partial",
  Good = "good",
  /** At least one dimension the evidence couldn't settle. */
  Unknown = "unknown",
}

// TS-only: computed on read from the board's Steering view.
/** What Steering can say about who wrote each of Code's issues. */
export enum CodeIssueTraceStatus {
  /** Steering is queued or running, so the authors aren't known yet. */
  Tracing = "tracing",
  Traced = "traced",
  /** Steering isn't enabled, didn't complete, or predates stored authors. */
  None = "none",
}
