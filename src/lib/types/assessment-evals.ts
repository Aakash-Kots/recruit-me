import type { z } from "zod/v4";
import type {
  AssessmentEnvironment,
  CheckRunConclusion,
  CheckRunStatus,
  PullRequestState,
} from "@/lib/enums/assessments";
import type {
  AssessmentEval,
  AssessmentEvalMilestone,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeCitationRejection,
  CodeQualityDimension,
  EngineeringProcessDimension,
  EvalEvidenceKind,
  EvidenceKeyRejection,
  ReviewDiffFileStatus,
} from "@/lib/enums/assessment-evals";
import type {
  CodeCitation,
  CodeQualityJudgeOutput,
  EvidenceKeyCitation,
  ReasoningEvidenceRef,
} from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";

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

/** One citation of any kind an eval can store: a code location, or an evidence key string. */
export type EvalCitation = CodeCitation | EvidenceKeyCitation;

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

// /////////////////////////////////////////////
/* Evidence keys */
// /////////////////////////////////////////////

/** A pull request on the assessment's repository, cited as `P:<number>`. */
export type PullRequestEvidenceRef = {
  kind: EvalEvidenceKind.PullRequest;
  number: number;
};

/** A server-recorded assessment milestone, cited as `T:<milestone>`. */
export type MilestoneEvidenceRef = {
  kind: EvalEvidenceKind.Milestone;
  milestone: AssessmentEvalMilestone;
};

/** Any evidence an eval can cite by key: the reasoning-graph kinds plus the eval-only ones. */
export type EvalEvidenceRef =
  | ReasoningEvidenceRef
  | PullRequestEvidenceRef
  | MilestoneEvidenceRef;

/** One evidence-key citation that did not check out, and why. */
export type RejectedEvidenceKey = {
  key: string;
  reason: EvidenceKeyRejection;
};

/** One dimension of a judge answer that cites evidence keys. */
export type EvidenceKeyJudgeDimension<TKey extends string> = {
  key: TKey;
  level: number;
  rationale: string;
  citations: EvidenceKeyCitation[];
};

/** One strength or concern of a judge answer that cites evidence keys. */
export type EvidenceKeyJudgeFinding = {
  text: string;
  citations: EvidenceKeyCitation[];
};

/** A judge answer whose every citation is an evidence key, whatever its dimensions. */
export type EvidenceKeyJudgeOutput<TKey extends string> = {
  level: number;
  summary: string;
  dimensions: EvidenceKeyJudgeDimension<TKey>[];
  strengths: EvidenceKeyJudgeFinding[];
  concerns: EvidenceKeyJudgeFinding[];
};

/** One judge answer, the keys it was shown, and the shown keys the database could not find. */
export type VerifyEvidenceKeyCitationsInput<TKey extends string> = {
  output: EvidenceKeyJudgeOutput<TKey>;
  shownKeys: ReadonlySet<string>;
  unresolvedKeys: ReadonlySet<string>;
};

/** The failures a retry turn names back to an evidence-key judge. */
export type EvidenceKeyRetryFeedback<TKey extends string> = {
  rejected: RejectedEvidenceKey[];
  uncitedDimensions: TKey[];
};

/** The judge's output with bad keys dropped, and what was dropped. */
export type EvidenceKeyCitationVerification<TKey extends string> =
  EvidenceKeyRetryFeedback<TKey> & {
    output: EvidenceKeyJudgeOutput<TKey>;
  };

// /////////////////////////////////////////////
/* Engineering process */
// /////////////////////////////////////////////

/** The submission's commits in compare order, the most recent kept up to the cap. */
export type AvailableSubmissionCommits = {
  isAvailable: true;
  shas: string[];
  /** Every commit in the submission, including any dropped by the cap. */
  totalCommitCount: number;
};

/** A submission GitHub could not compare, whose run is already settled. */
export type UnavailableSubmissionCommits = {
  isAvailable: false;
};

/** What `list-submission-commits` hands on: SHAs only, never messages. */
export type SubmissionCommitList =
  | AvailableSubmissionCommits
  | UnavailableSubmissionCommits;

/** How far the submission's commits have been ingested, which each poll round reads. */
export type SubmissionCommitIngest = {
  missingShaCount: number;
  countedCandidateCommitCount: number;
};

/** The assessment timestamps a milestone key can point at. */
export type AssessmentEvalMilestoneTimes = {
  invitedAt: Date;
  acceptedAt: Date | null;
  startBy: Date | null;
  startedAt: Date | null;
  dueAt: Date | null;
  submittedAt: Date | null;
};

/** One milestone that happened, and when the server recorded it. */
export type AssessmentEvalMilestoneAt = {
  milestone: AssessmentEvalMilestone;
  at: Date;
};

/** One check run on a submission commit. */
export type EngineeringProcessCheckRun = {
  name: string;
  status: CheckRunStatus;
  conclusion: CheckRunConclusion | null;
};

/** One counted candidate commit of the submission, with the checks run on it. */
export type EngineeringProcessCommit = {
  sha: string;
  message: string;
  authoredAt: Date;
  committedAt: Date;
  additions: number;
  deletions: number;
  /** Null when GitHub could not compute it. */
  changedFileCount: number | null;
  checkRuns: EngineeringProcessCheckRun[];
};

/** One pull request on the assessment's repository, without its body. */
export type EngineeringProcessPullRequest = {
  number: number;
  title: string;
  state: PullRequestState;
  isDraft: boolean;
  headRef: string;
  commitCount: number;
  additions: number;
  deletions: number;
  changedFileCount: number;
  openedAt: Date;
  mergedAt: Date | null;
  closedAt: Date | null;
};

/** Everything in or around the submission the judge is told about but not shown line by line. */
export type EngineeringProcessCoverage = {
  totalCommitCount: number;
  omittedByCapCount: number;
  notIngestedCount: number;
  baselineCommitCount: number;
  mergeCommitCount: number;
  otherAuthorCommitCount: number;
  /** Counted candidate commits on the repository the submission does not contain; null when the cap hides which. */
  outsideSubmissionCount: number | null;
};

/** Everything the engineering-process judge reads for one submission. */
export type EngineeringProcessInputs = {
  briefTitle: string;
  briefBody: string;
  milestones: AssessmentEvalMilestoneAt[];
  /** Counted candidate commits only, oldest first in compare order. */
  commits: EngineeringProcessCommit[];
  pullRequests: EngineeringProcessPullRequest[];
  coverage: EngineeringProcessCoverage;
};

/** One engineering-process attempt's inputs, and the failures to correct on a retry. */
export type BuildEngineeringProcessMessagesInput = {
  inputs: EngineeringProcessInputs;
  /** Null on the first attempt. */
  retry: EvidenceKeyRetryFeedback<EngineeringProcessDimension> | null;
};

/** The conversation the engineering-process judge answers, and every key it was shown. */
export type EngineeringProcessMessages = {
  messages: CompletionMessage[];
  shownKeys: ReadonlySet<string>;
};

/** The flags one commit line carries; each is a hint, never proof. */
export type CommitTimeAnomalies = {
  isTimeBeforePrevious: boolean;
  isPossiblyRewritten: boolean;
};

/** A commit's author-reported commit time, which the anomaly flags read. */
export type CommitTimes = {
  committedAt: Date;
};
