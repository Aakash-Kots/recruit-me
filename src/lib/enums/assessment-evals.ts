// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_eval` pgEnum in schema.ts.
/** One platform-standard eval a submission can be judged by. */
export enum AssessmentEval {
  CodeQuality = "code_quality",
  AiCollaboration = "ai_collaboration",
  EngineeringProcess = "engineering_process",
  Runnability = "runnability",
  ObservedWorkflow = "observed_workflow",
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

// Mirrors the `assessment_eval_run_event_source` pgEnum in schema.ts.
/** Who recorded one eval run event: the server's batch workflow or the reviewer in its VM. */
export enum EvalRunEventSource {
  Server = "server",
  Runner = "runner",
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
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the code-quality eval grades the candidate's diff on. */
export enum CodeQualityDimension {
  StructureAndDesign = "structure_and_design",
  Readability = "readability",
  ErrorHandling = "error_handling",
  Testing = "testing",
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the engineering-process eval grades the candidate's history on. */
export enum EngineeringProcessDimension {
  IncrementalProgress = "incremental_progress",
  CommitHygiene = "commit_hygiene",
  Prioritisation = "prioritisation",
  TimeManagement = "time_management",
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the AI-collaboration eval grades the candidate's captured sessions on. */
export enum AiCollaborationDimension {
  PromptClarityAndContext = "prompt_clarity_and_context",
  TaskDecomposition = "task_decomposition",
  VerificationOfAiOutput = "verification_of_ai_output",
  SteeringAndRecovery = "steering_and_recovery",
}

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the observed-workflow eval grades the screen recording on. */
export enum ObservedWorkflowDimension {
  AgentOversight = "agent_oversight",
  VerificationInPractice = "verification_in_practice",
  ResearchAndOrientation = "research_and_orientation",
  FocusAndRecovery = "focus_and_recovery",
}

// Mirrors the `ai_collaboration_digest_scope` pgEnum in schema.ts.
/** What one stored AI-collaboration digest condenses. */
export enum AiCollaborationDigestScope {
  /** One window of a session's activity, read straight from its lines. */
  Window = "window",
  /** A whole session, rolled up from its window digests. */
  Session = "session",
}

// TS-only: returned to the workflow, which logs every outcome but `Digested`.
/** How one window's digest step ended. */
export enum AiCollaborationWindowDigestOutcome {
  /** Digested from the rows its bounds cover. */
  Digested = "digested",
  /** Digested, but only after the bounded read failed its check and the whole session was read. */
  DigestedFromFullLoad = "digested_from_full_load",
  /** Every attempt's items lost their citations, so nothing was stored. */
  CitationsRejected = "citations_rejected",
  /** Neither read found the window. */
  WindowNotFound = "window_not_found",
}

// TS-only: a run settled for a reason stores the reason's fixed sentence in `summary`.
/** Why a run was settled `skipped` or `not_assessable` without a judgement. */
export enum AssessmentEvalSettleReason {
  EmptySubmission = "empty_submission",
  NoBaseline = "no_baseline",
  NoReviewableFiles = "no_reviewable_files",
  CompareUnavailable = "compare_unavailable",
  NoCandidateCommits = "no_candidate_commits",
  LocalEnvironment = "local_environment",
  NoCapturedPrompts = "no_captured_prompts",
  NoRecording = "no_recording",
  RecordingConsentPredatesAnalysis = "recording_consent_predates_analysis",
  FootageDeleted = "footage_deleted",
  LowRecordingCoverage = "low_recording_coverage",
  NoObservableFootage = "no_observable_footage",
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

// TS-only: eval-scoped evidence kinds beside `ReasoningEvidenceKind`, which the
// reasoning graph, copilot and graph UI read and so must not widen.
/** A kind of evidence only an eval cites: a pull request, an assessment milestone or a recording moment. */
export enum EvalEvidenceKind {
  PullRequest = "pull_request",
  Milestone = "milestone",
  /** One observed moment of a screen-recording window, keyed `O:<window>.<index>`. */
  RecordingMoment = "recording_moment",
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

// TS-only: a verification outcome fed back to the judge on a retry, never stored.
/** Why an evidence-key citation did not check out. */
export enum EvidenceKeyRejection {
  Malformed = "malformed",
  NotShown = "not_shown",
  Unresolved = "unresolved",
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

// TS-only: resolved on the server for display, never stored.
/** What one stored eval citation points at once it is resolved against the assessment. */
export enum EvalCitationKind {
  Code = "code",
  /** A line range of a file at the submitted head. */
  CodeLines = "code_lines",
  Prompt = "prompt",
  Event = "event",
  Message = "message",
  Commit = "commit",
  PullRequest = "pull_request",
  Milestone = "milestone",
  /** A moment the observed-workflow eval saw in the screen recording. */
  RecordingMoment = "recording_moment",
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
  /** Pending or running, including AI collaboration's wait for late activity. */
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
