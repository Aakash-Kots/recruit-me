import type { z } from "zod/v4";
import type { AssessmentEnvironment } from "@/lib/enums/assessments";
import type {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeCitationRejection,
  CodeQualityDimension,
  ReviewDiffFileStatus,
} from "@/lib/enums/assessment-evals";
import type { CodeCitation, CodeQualityJudgeOutput } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Catalog */
// /////////////////////////////////////////////

/** How one eval is named and explained to the company that toggles it. */
export type AssessmentEvalCatalogEntry = {
  label: string;
  /** The question a recruiter reads the result as answering. */
  question: string;
  description: string;
};

/** Level 1 through level 5, in order. */
export type EvalLevelDescriptors = readonly [string, string, string, string, string];

/** One graded dimension of an eval, with the anchored text of each level. */
export type EvalDimensionDefinition<TKey extends string> = {
  key: TKey;
  label: string;
  levelDescriptors: EvalLevelDescriptors;
};

// /////////////////////////////////////////////
/* Eligibility */
// /////////////////////////////////////////////

/** Everything the eligibility rules read, none of which needs I/O. */
export type EvalEligibilityInput = {
  eval: AssessmentEval;
  environment: AssessmentEnvironment;
  headSha: string;
  baselineSha: string | null;
};

/** A run that should be judged. */
export type PendingEvalEligibility = {
  status: AssessmentEvalRunStatus.Pending;
};

/** A run settled at creation, with the reason it will never be judged. */
export type SettledEvalEligibility = {
  status:
    | AssessmentEvalRunStatus.Skipped
    | AssessmentEvalRunStatus.NotAssessable;
  reason: AssessmentEvalSettleReason;
};

/** Whether a run is created pending or already settled. */
export type EvalEligibility = PendingEvalEligibility | SettledEvalEligibility;

// /////////////////////////////////////////////
/* Orchestration */
// /////////////////////////////////////////////

/** What the orchestrator needs to create one submission's runs. */
export type EvalOrchestrationContext = {
  assessmentId: string;
  organizationId: string;
  environment: AssessmentEnvironment;
  /** The evals pinned onto the assessment at issue. */
  evals: AssessmentEval[];
  headSha: string;
  baselineSha: string | null;
};

/** One run waiting for its per-eval function. */
export type PendingEvalRun = {
  runId: string;
  eval: AssessmentEval;
  attempt: number;
};

/** Every pending run for one submission, and the org the run events are keyed on. */
export type CreatedEvalRuns = {
  organizationId: string;
  pendingRuns: PendingEvalRun[];
};

/** A run a per-eval function now owns, moved from pending to running. */
export type ClaimedEvalRun = {
  runId: string;
  assessmentId: string;
  organizationId: string;
  eval: AssessmentEval;
  headSha: string;
  attempt: number;
};

/** A run reset for another attempt, with the attempt its event carries. */
export type RerunEvalRun = {
  runId: string;
  attempt: number;
};

// /////////////////////////////////////////////
/* Stored results */
// /////////////////////////////////////////////

/** One eval's dimension enum and citation schema, from which its output schema is built. */
export type BuildEvalJudgeOutputSchemaInput<
  TDimension extends z.core.util.EnumLike,
  TCitation extends z.ZodType,
> = {
  dimension: TDimension;
  citation: TCitation;
};

/** One citation of any kind an eval can store; later evals widen the union. */
export type EvalCitation = CodeCitation;

/** One dimension of a completed run, as stored in `dimensions` jsonb. */
export type StoredEvalDimension = {
  key: string;
  level: number;
  rationale: string;
  citations: EvalCitation[];
};

/** One strength or concern of a completed run, as stored in jsonb. */
export type StoredEvalFinding = {
  text: string;
  citations: EvalCitation[];
};

/** A judgement that verified, with the level and the cited evidence. */
export type CompletedEvalJudgement = {
  status: AssessmentEvalRunStatus.Completed;
  level: number;
  summary: string;
  dimensions: StoredEvalDimension[];
  strengths: StoredEvalFinding[];
  concerns: StoredEvalFinding[];
  promptVersion: number;
  modelId: string;
  providerSlug: string | null;
};

/** A judgement whose citations never verified, which stores no level. */
export type CitationFailedEvalJudgement = {
  status: AssessmentEvalRunStatus.CitationFailed;
  error: string;
  promptVersion: number;
  modelId: string;
  providerSlug: string | null;
};

/** What every eval's judge step hands to `store`. */
export type EvalJudgement = CompletedEvalJudgement | CitationFailedEvalJudgement;

// /////////////////////////////////////////////
/* Review diff */
// /////////////////////////////////////////////

/** One changed file of the baseline-to-head compare. */
export type ReviewDiffFile = {
  path: string;
  previousPath: string | null;
  status: ReviewDiffFileStatus;
  /** Null when GitHub omits it: a binary file, or one too large to render. */
  patch: string | null;
  additions: number;
  deletions: number;
};

/** A file whose patch is sent to the judge whole. */
export type ReviewedDiffFile = Omit<ReviewDiffFile, "patch"> & {
  patch: string;
};

/** The compare as GitHub returned it, before anything is filtered. */
export type FetchedReviewDiff = {
  /** The merge base actually diffed, not necessarily the stored baseline. */
  baseSha: string;
  files: ReviewDiffFile[];
  /** GitHub's per-compare file cap was hit, so some files were never listed. */
  isFileCapReached: boolean;
};

/** The compare's files and whether GitHub capped them, which preparation reads. */
export type PrepareReviewDiffInput = {
  files: ReviewDiffFile[];
  isFileCapReached: boolean;
};

/** The diff the judge sees, and every path it was not shown, by reason. */
export type PreparedReviewDiff = {
  reviewedFiles: ReviewedDiffFile[];
  ignoredPaths: string[];
  nameOnlyPaths: string[];
  unreviewedPaths: string[];
  wasTruncated: boolean;
  reviewedChars: number;
};

/** What `measure-diff` hands on: counts only, never the diff itself. */
export type MeasuredReviewDiff = {
  isReviewable: boolean;
  reviewedFileCount: number;
  reviewedChars: number;
};

/** One `@@` hunk of a unified-diff patch. */
export type DiffHunk = {
  /** The whole `@@` line as it appeared in the patch. */
  header: string;
  /** The `@@ -a,b +c,d @@` prefix with omitted counts written as 1. */
  range: string;
  /** The hunk's body lines, each still carrying its diff marker. */
  lines: string[];
};

// /////////////////////////////////////////////
/* Judge */
// /////////////////////////////////////////////

/** One citation that did not check out, and why. */
export type RejectedCodeCitation = {
  path: string;
  hunkHeader: string;
  reason: CodeCitationRejection;
};

/** One judge answer and the prepared diff its citations must point into. */
export type VerifyCodeCitationsInput = {
  output: CodeQualityJudgeOutput;
  diff: PreparedReviewDiff;
};

/** The judge's output with bad citations dropped, and what was dropped. */
export type CodeCitationVerification = {
  output: CodeQualityJudgeOutput;
  rejected: RejectedCodeCitation[];
  /** Dimensions left with no valid citation; the run passes only when empty. */
  uncitedDimensions: CodeQualityDimension[];
};

/** The verification failures the retry turn names back to the judge. */
export type CodeQualityRetryFeedback = {
  rejected: RejectedCodeCitation[];
  uncitedDimensions: CodeQualityDimension[];
};

/** The shared system turn's parts, which R2–R4b fill with their own contract. */
export type BuildEvalSystemTurnInput = {
  instructions: string;
  promptVersion: number;
  dimensions: readonly EvalDimensionDefinition<string>[];
  briefTitle: string;
  briefBody: string;
  citationContract: string;
  untrustedDataLine: string;
};

/** Everything the code-quality judge is shown for one attempt. */
export type BuildCodeQualityMessagesInput = {
  briefTitle: string;
  briefBody: string;
  diff: PreparedReviewDiff;
  /** Null on the first attempt; the failures to correct on the retry. */
  retry: CodeQualityRetryFeedback | null;
};
