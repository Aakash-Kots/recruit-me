// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_eval` pgEnum in schema.ts.
/** One platform-standard eval a submission can be judged by. */
export enum AssessmentEval {
  Code = "code",
  Steering = "steering",
}

// Mirrors the `assessment_eval_run_status` pgEnum in schema.ts.
/** Where one eval run stands, from created to one of its five terminal outcomes. */
export enum AssessmentEvalRunStatus {
  Pending = "pending",
  Running = "running",
  Completed = "completed",
  CitationFailed = "citation_failed",
  Failed = "failed",
  Skipped = "skipped",
  NotAssessable = "not_assessable",
}

// Mirrors the `assessment_eval_run_event_kind` pgEnum in schema.ts.
/** One thing that happened while an agentic eval run was queued or reviewing. */
export enum EvalRunEventKind {
  Claimed = "claimed",
  CapacityWaiting = "capacity_waiting",
  SandboxStarted = "sandbox_started",
  ScopeListed = "scope_listed",
  TurnStarted = "turn_started",
  ModelStep = "model_step",
  ToolCall = "tool_call",
  ModelRetry = "model_retry",
  StepCapReached = "step_cap_reached",
  AnswerChecked = "answer_checked",
  AnswerAccepted = "answer_accepted",
  Finished = "finished",
  /** A run recorded the session record and upstream attempts it read. */
  InputsPinned = "inputs_pinned",
}

// Mirrors the `assessment_eval_run_event_source` pgEnum in schema.ts.
/** What wrote an eval run event: the server's workflow or the reviewer in its VM. */
export enum EvalRunEventSource {
  Server = "server",
  Runner = "runner",
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension any code eval profile can grade the candidate's diff on. */
export enum CodeDimension {
  StructureAndDesign = "structure_and_design",
  Readability = "readability",
  ErrorHandling = "error_handling",
  Testing = "testing",
  FitWithCodebase = "fit_with_codebase",
  ChangeFootprint = "change_footprint",
  Diagnosis = "diagnosis",
  RegressionProtection = "regression_protection",
  BehaviourPreservation = "behaviour_preservation",
  DesignImprovement = "design_improvement",
  PerformanceImprovement = "performance_improvement",
  PerformanceTradeoffs = "performance_tradeoffs",
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the steering eval grades the candidate's incidents on. */
export enum SteeringDimension {
  Oversight = "oversight",
  CatchingMistakes = "catching_mistakes",
  Recovery = "recovery",
}

// TS-only: a run settled for a reason stores the reason's fixed sentence in `summary`.
/** Why a run was settled `skipped` or `not_assessable` without a judgement. */
export enum AssessmentEvalSettleReason {
  EmptySubmission = "empty_submission",
  NoBaseline = "no_baseline",
  NoReviewableFiles = "no_reviewable_files",
  CompareUnavailable = "compare_unavailable",
  LocalEnvironment = "local_environment",
  NoRecording = "no_recording",
  RecordingConsentPredatesAnalysis = "recording_consent_predates_analysis",
  FootageDeleted = "footage_deleted",
  LowRecordingCoverage = "low_recording_coverage",
  /** A take-home is never recorded, so there is no footage to check. */
  TakeHome = "take_home",
  /** The recording was still unfinalized when the session record froze. */
  RecordingNotFinalized = "recording_not_finalized",
  /** The run spent its model cap before it could answer. */
  CostCapReached = "cost_cap_reached",
  /** No Steering dimension had enough counted incidents for a level. */
  TooLittleAgentWork = "too_little_agent_work",
}

// TS-only: a verification outcome fed back to the agent on a retry, never stored.
/** Why a `{ path, startLine, endLine, quote }` citation did not check out against the head. */
export enum CodeLineCitationRejection {
  /** Not a file at the submitted head. */
  UnknownPath = "unknown_path",
  /** A file at head, but not a reviewable changed file. */
  OutOfScopePath = "out_of_scope_path",
  /** Starts before line 1, ends before it starts, or ends past the file. */
  InvalidRange = "invalid_range",
  RangeTooLong = "range_too_long",
  /** Overlaps no line the candidate added or changed. */
  UnchangedLines = "unchanged_lines",
  QuoteTooShort = "quote_too_short",
  QuoteNotInRange = "quote_not_in_range",
}

// TS-only: lives inside the `issues` jsonb, never a column.
/** What kind of problem a Code eval issue is. */
export enum CodeEvalIssueCategory {
  /** Wrong behaviour. */
  Defect = "defect",
  /** Unsafe behaviour. */
  Security = "security",
  /** Changed behaviour with no test. */
  TestGap = "test_gap",
  /** Works, but costly to change. */
  Maintainability = "maintainability",
}

// TS-only: lives inside the `issues` jsonb, never a column.
/** How much a Code eval issue breaks, and for whom. */
export enum CodeEvalIssueSeverity {
  High = "high",
  Medium = "medium",
  Low = "low",
}

// TS-only: lives inside the `issues` jsonb. There is no `confirmed`: the
// reviewer runs nothing, so nothing it writes is proven.
/** How sure the reviewer is that a Code eval issue is real. */
export enum CodeEvalIssueConfidence {
  /** The code shows it. */
  Likely = "likely",
  /** It depends on something the code does not show. */
  Possible = "possible",
}

// TS-only: lives inside evidence refs, never a column.
/** A kind of GitHub or lifecycle evidence an eval cites: a commit, a pull request or an assessment milestone. */
export enum EvalEvidenceKind {
  Commit = "commit",
  PullRequest = "pull_request",
  Milestone = "milestone",
}

// TS-only: the body of a `T:` evidence key. Completed and closed come after
// collection, so they are not evidence of how the work was run.
/** A server-recorded moment in an assessment's life that an eval can cite. */
export enum AssessmentEvalMilestone {
  Invited = "invited",
  Accepted = "accepted",
  StartBy = "start_by",
  Started = "started",
  Due = "due",
  Submitted = "submitted",
}

// TS-only: how one segment of a level meter draws, derived from a run's level.
/** One segment of the five-segment meter an eval level is drawn as. */
export enum EvalMeterSegmentTone {
  /** At or below the level. */
  Filled = "filled",
  /** Above the level. */
  Track = "track",
  /** No level exists, which must never look like a low one. */
  Absent = "absent",
}

// TS-only: a display size, never stored.
/** How large an eval level meter draws. */
export enum EvalLevelMeterSize {
  /** On an eval tile and in its sheet. */
  Default = "default",
  /** Inline beside a chip's label. */
  Compact = "compact",
}

// TS-only: a display grouping, never stored.
/** Which list an eval report's finding sits in, which sets how it is headed and tinted. */
export enum EvalFindingTone {
  Concern = "concern",
  Strength = "strength",
}

// TS-only: resolved on the server for display, never stored.
/** What one stored eval citation points at once it is resolved against the assessment. */
export enum EvalCitationKind {
  Code = "code",
  /** A line range of a file at the submitted head. */
  CodeLines = "code_lines",
  Commit = "commit",
  PullRequest = "pull_request",
  Milestone = "milestone",
  /** A Steering incident, cited by its `X` key. */
  Incident = "incident",
  /** A point in a Steering incident's footage, cited by its `M:X3:01` key. */
  Moment = "moment",
  /** A key that no longer names evidence of this assessment. */
  Unresolved = "unresolved",
}

// TS-only: a cohort count's column, derived from a run's status and level.
/** One bucket of a brief's per-eval level distribution. */
export enum EvalDistributionBucket {
  Level1 = "level_1",
  Level2 = "level_2",
  Level3 = "level_3",
  Level4 = "level_4",
  Level5 = "level_5",
  NotAssessable = "not_assessable",
  Skipped = "skipped",
  CitationsIncomplete = "citations_incomplete",
  Failed = "failed",
  /** Completed with a level the UI hides until the eval is released. */
  InCalibration = "in_calibration",
  /** Pending or running, including a downstream eval waiting on its upstreams. */
  Queued = "queued",
  /** The eval is visible on the assessment but has no run on the submitted head. */
  NotRun = "not_run",
}

// TS-only: `?sort=` holds one of these, or an `AssessmentEval` value for `Eval`.
/** What a brief's collected-assessment table is sorted by. */
export enum BriefCohortSortKey {
  Collected = "collected",
  Name = "name",
  Eval = "eval",
}
