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

// TS-only: stored as a key inside the `dimensions` jsonb, never as a column.
/** One dimension the code-quality eval grades the candidate's diff on. */
export enum CodeQualityDimension {
  StructureAndDesign = "structure_and_design",
  Readability = "readability",
  ErrorHandling = "error_handling",
  Testing = "testing",
}

// TS-only: a run settled for a reason stores the reason's fixed sentence in `summary`.
/** Why a run was settled `skipped` or `not_assessable` without a judgement. */
export enum AssessmentEvalSettleReason {
  EmptySubmission = "empty_submission",
  NoBaseline = "no_baseline",
  NoReviewableFiles = "no_reviewable_files",
  CompareUnavailable = "compare_unavailable",
}

// TS-only: a verification outcome fed back to the judge on a retry, never stored.
/** Why a `{ path, hunkHeader, quote }` citation did not check out against the diff. */
export enum CodeCitationRejection {
  UnknownPath = "unknown_path",
  UnreviewedPath = "unreviewed_path",
  UnknownHunk = "unknown_hunk",
  QuoteTooShort = "quote_too_short",
  QuoteNotInHunk = "quote_not_in_hunk",
}

// TS-only: mirrors the `status` GitHub's compare API reports per changed file.
/** How a file changed between the baseline and the submitted head. */
export enum ReviewDiffFileStatus {
  Added = "added",
  Removed = "removed",
  Modified = "modified",
  Renamed = "renamed",
  Copied = "copied",
  Changed = "changed",
  Unchanged = "unchanged",
}
