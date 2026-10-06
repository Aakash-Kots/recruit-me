import type { ReactNode } from "react";
import type { z } from "zod/v4";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import type {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentFormat,
  CheckRunConclusion,
  CheckRunStatus,
  CodeTaskType,
  PullRequestState,
} from "@/lib/enums/assessments";
import type {
  AssessmentEval,
  AssessmentEvalMilestone,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  BriefCohortSortKey,
  CodeLineCitationRejection,
  CodeDimension,
  EngineeringProcessDimension,
  EvalCitationKind,
  EvalDistributionBucket,
  EvalEvidenceKind,
  EvidenceKeyRejection,
} from "@/lib/enums/assessment-evals";
import type { CriterionVerdict } from "@/lib/enums/success-criteria";
import type {
  CodeCitation,
  CodeCriterionAnswer,
  CodeLineCitation,
  CodeEvalAgentOutput,
  CodeTaskReferenceSnapshot,
  EvidenceKeyCitation,
  StoredCriterionVerdict,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";
import type { AssessmentSummary } from "@/lib/types/assessments";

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
export type EvalLevelDescriptors = readonly [
  string,
  string,
  string,
  string,
  string,
];

/** One graded dimension of an eval, with the anchored text of each level. */
export type EvalDimensionDefinition<TKey extends string> = {
  key: TKey;
  label: string;
  levelDescriptors: EvalLevelDescriptors;
};

/** One dimension a code eval profile grades, and its share of the overall level. */
export type CodeProfileDimension = {
  key: CodeDimension;
  /** Whole percent; a profile's four sum to 100. */
  weightPercent: number;
};

/** How the Code eval grades one task type. */
export type CodeEvalProfile = {
  version: number;
  /** Exactly four, in display order. */
  dimensions: readonly CodeProfileDimension[];
  /** Replaces the instruction sentence that says where to start reading. */
  procedure: string;
  /** Appended to the shared calibration. */
  calibration: readonly string[];
  /** Appended to the reference rules when a reference is rendered. */
  referenceGuide: readonly string[];
};

/** Which profile, and which version of it, graded a Code run. */
export type CodeEvalProfileStamp = {
  codeTaskType: CodeTaskType;
  profileVersion: number;
};

/** The eval whose dimensions to list, and the task type that picks a Code profile. */
export type ResolveEvalDimensionsInput = {
  eval: AssessmentEval;
  /** Null reads as General. */
  codeTaskType: CodeTaskType | null;
};

/** One Code answer's graded dimensions, and the profile that weighs them. */
export type ComputeCodeEvalLevelInput = {
  dimensions: readonly CodeEvalLevelDimension[];
  profile: CodeEvalProfile;
};

/** A graded dimension's key and level, all the overall level is computed from. */
export type CodeEvalLevelDimension = {
  key: string;
  level: number;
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

/** A running eval run, resolved from the model-proxy token it holds. */
export type AuthenticatedEvalRun = {
  runId: string;
  attempt: number;
  eval: AssessmentEval;
  costNanoUsd: number;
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
  /** Defaults to the shared limits every eval used before code review tightened its own. */
  limits?: EvalOutputLimits;
};

/** The dimensions one code eval profile grades, which its answer must cover exactly. */
export type BuildCodeEvalAgentOutputSchemaInput = {
  dimensionKeys: readonly CodeDimension[];
};

/** How many findings, and how many characters of prose, one eval's judge output may hold. */
export type EvalOutputLimits = {
  /** The most strengths, and separately the most concerns. */
  maxFindings: number;
  summaryMaxChars: number;
  rationaleMaxChars: number;
  findingMaxChars: number;
};

/** One citation of any kind an eval can store: a hunk, a line range, or an evidence key string. */
export type EvalCitation =
  | CodeCitation
  | CodeLineCitation
  | EvidenceKeyCitation;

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
  /** A Code run's verdict per pinned criterion; absent or null when it judged none. */
  criteria?: StoredCriterionVerdict[] | null;
  /** A Code run's profile; absent or null on every other eval. */
  codeProfile?: CodeEvalProfileStamp | null;
  promptVersion: number;
  modelId: string;
  providerSlug: string | null;
};

/** A judgement whose citations never verified, which stores no level. */
export type CitationFailedEvalJudgement = {
  status: AssessmentEvalRunStatus.CitationFailed;
  error: string;
  /** A Code run's profile; absent or null on every other eval. */
  codeProfile?: CodeEvalProfileStamp | null;
  promptVersion: number;
  modelId: string;
  providerSlug: string | null;
};

/** What every eval's judge step hands to `store`. */
export type EvalJudgement =
  | CompletedEvalJudgement
  | CitationFailedEvalJudgement;

// /////////////////////////////////////////////
/* Judge */
// /////////////////////////////////////////////

/** The shared system turn's parts, which R2–R4b fill with their own contract. */
export type BuildEvalSystemTurnInput = {
  instructions: string;
  promptVersion: number;
  dimensions: readonly EvalDimensionDefinition<string>[];
  briefTitle: string;
  briefBody: string;
  citationContract: string;
  untrustedDataLine: string;
  /** The most strengths and concerns rule 4 allows; defaults to the shared limit. */
  maxFindings?: number;
  /** Rules replacing the shared brevity rules; defaults to them. */
  lengthRules?: readonly string[];
  /** True when the overall level is computed from the dimensions, so the judge gives none. */
  isLevelComputed?: boolean;
};

/** Lines of a file at head, 1-based and inclusive. */
export type ChangedLineRange = {
  start: number;
  end: number;
};

/** A file at head a line citation is checked against; only cited paths need content. */
export type ReviewScopeFile = {
  path: string;
  content: string;
  changedRanges: ChangedLineRange[];
};

/** One agent answer, and the head files and scope its citations must point into. */
export type VerifyCodeLineCitationsInput = {
  output: CodeEvalAgentOutput;
  /** The answers for the attempt's pinned criteria, read apart from the output. */
  criteria: readonly CodeCriterionAnswer[];
  /** Every cited path that exists at head. */
  files: ReadonlyMap<string, ReviewScopeFile>;
  /** Every reviewable changed path. */
  scopePaths: ReadonlySet<string>;
};

/** One line citation that did not check out, and why. */
export type RejectedCodeLineCitation = {
  path: string;
  startLine: number;
  endLine: number;
  reason: CodeLineCitationRejection;
};

/** The agent's output with bad citations dropped, and what was dropped. */
export type CodeLineCitationVerification = {
  output: CodeEvalAgentOutput;
  rejected: RejectedCodeLineCitation[];
  /** Dimensions left with no valid citation; the run passes only when empty. */
  uncitedDimensions: CodeDimension[];
  /** The criteria answers with bad citations dropped. */
  criteria: CodeCriterionAnswer[];
  /** Criteria answered met or partly met whose citations all failed; never fails the run. */
  uncitedCriteria: string[];
};

/** A raw agent answer and the pinned criterion ids its criteria are read against. */
export type ReadCodeCriterionAnswersInput = {
  answer: unknown;
  criterionIds: readonly string[];
};

/** The well-formed answers for pinned criteria, what was dropped, and which ids went unanswered. */
export type CodeCriterionAnswerRead = {
  answers: CodeCriterionAnswer[];
  /** Malformed, unknown and duplicate entries, worded for the retry turn. */
  issues: string[];
  missingIds: string[];
};

// The agent's structured output is parsed by us, not by an SDK that retries on
// its own, so schema refinement messages go back to it too.
/** The failures the agent's retry turn names back to it. */
export type CodeReviewRetryFeedback = {
  rejected: RejectedCodeLineCitation[];
  uncitedDimensions: CodeDimension[];
  uncitedCriteria: string[];
  missingCriteria: string[];
  schemaIssues: string[];
};

/** The facts about one attempt the code reviewer calibrates its grading against. */
export type CodeReviewAssessmentContext = {
  roleName: string;
  stackTags: readonly string[];
  format: AssessmentFormat;
  /** Set on timed attempts only. */
  timeLimitMinutes: number | null;
  /** The role assessment's effort estimate, which only a take-home attempt is held to. */
  expectedHours: number;
  /** Set only when a timed attempt's candidate pressed Start. */
  startedAt: Date | null;
  submittedAt: Date | null;
  collectionReason: AssessmentCollectionReason;
  environment: AssessmentEnvironment;
  aiKeyProviders: readonly AiKeyProvider[];
};

/** The brief, the attempt and the commits one agent review runs between. */
export type BuildCodeReviewAgentPromptInput = {
  briefTitle: string;
  briefBody: string;
  baselineSha: string;
  headSha: string;
  assessment: CodeReviewAssessmentContext;
  /** The attempt's pinned criteria, or null when none were set. */
  successCriteria: SuccessCriterionSnapshot | null;
  /** The attempt's pinned task type; null on an attempt issued before task types, read as General. */
  codeTaskType: CodeTaskType | null;
  /** The attempt's pinned grader-only reference, or null when none was written. */
  codeTaskReference: CodeTaskReferenceSnapshot | null;
};

/** The agent reviewer's system prompt and its trusted opening user turn. */
export type CodeReviewAgentPrompt = {
  system: string;
  user: string;
};

/** The changed paths the agent may cite, may ignore, and cannot see in the working tree. */
export type RenderCodeReviewScopeInput = {
  scopePaths: string[];
  ignoredPaths: string[];
  /** Agent config files the candidate committed, moved out so they can't configure the reviewer. */
  quarantinedPaths: string[];
};

// /////////////////////////////////////////////
/* Evidence keys */
// /////////////////////////////////////////////

/** A commit on the assessment's repository, cited as `C:<sha>`. */
export type CommitEvidenceRef = {
  kind: EvalEvidenceKind.Commit;
  sha: string;
};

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

/** Any GitHub or lifecycle evidence an eval can cite by key. */
export type EvalEvidenceRef =
  | CommitEvidenceRef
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

/** One cited key, and the sets it is checked against. */
export type ClassifyEvidenceKeyInput = {
  key: string;
  shownKeys: ReadonlySet<string>;
  unresolvedKeys: ReadonlySet<string>;
};

/** The conversation an evidence-key judge answers, and every key it was shown. */
export type EvidenceKeyJudgeMessages = {
  messages: CompletionMessage[];
  shownKeys: ReadonlySet<string>;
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

/** The flags one commit line carries; each is a hint, never proof. */
export type CommitTimeAnomalies = {
  isTimeBeforePrevious: boolean;
  isPossiblyRewritten: boolean;
};

/** A commit's author-reported commit time, which the anomaly flags read. */
export type CommitTimes = {
  committedAt: Date;
};

// /////////////////////////////////////////////
/* Results display */
// /////////////////////////////////////////////

/** A commit on the assessment's repository, cited by its `C:` key. */
export type CommitEvidenceResolution = {
  kind: EvalCitationKind.Commit;
  key: string;
  sha: string;
  /** The commit message's first line. */
  subject: string;
};

/** A pull request on the assessment's repository, cited by its `P:` key. */
export type PullRequestEvidenceResolution = {
  kind: EvalCitationKind.PullRequest;
  key: string;
  number: number;
  title: string;
};

/** A milestone the assessment reached, cited by its `T:` key. */
export type MilestoneEvidenceResolution = {
  kind: EvalCitationKind.Milestone;
  key: string;
  milestone: AssessmentEvalMilestone;
  at: Date;
};

/** A key naming no evidence of this assessment: malformed, or deleted since it was cited. */
export type UnresolvedEvidenceResolution = {
  kind: EvalCitationKind.Unresolved;
  key: string;
};

/** What one evidence key names in an assessment, resolved for display. */
export type AssessmentEvidenceResolution =
  | CommitEvidenceResolution
  | PullRequestEvidenceResolution
  | MilestoneEvidenceResolution
  | UnresolvedEvidenceResolution;

/** A GitHub link for a citation, null when the assessment has no repository. */
export type EvalCitationLink = {
  href: string | null;
};

/** A code location a code-eval claim cites, linked to the file at the submitted head. */
export type CodeEvalCitationView = CodeCitation &
  EvalCitationLink & {
    kind: EvalCitationKind.Code;
  };

/** A line range a code-eval claim cites, linked to those lines at the submitted head. */
export type CodeLinesEvalCitationView = CodeLineCitation &
  EvalCitationLink & {
    kind: EvalCitationKind.CodeLines;
  };

/** A cited commit, linked to it on GitHub. */
export type CommitEvalCitationView = CommitEvidenceResolution &
  EvalCitationLink;

/** A cited pull request, linked to it on GitHub. */
export type PullRequestEvalCitationView = PullRequestEvidenceResolution &
  EvalCitationLink;

/** One stored citation, resolved on the server so a sheet renders it without lookups. */
export type AssessmentEvalCitationView =
  | CodeEvalCitationView
  | CodeLinesEvalCitationView
  | CommitEvalCitationView
  | PullRequestEvalCitationView
  | MilestoneEvidenceResolution
  | UnresolvedEvidenceResolution;

/** One graded dimension of a completed run, in the order its eval defines. */
export type AssessmentEvalDimensionView = {
  /** The stored key, shown as the label when the catalog no longer defines it. */
  key: string;
  label: string;
  level: number;
  /** The anchored text of this level, or null for a dimension the catalog no longer defines. */
  descriptor: string | null;
  rationale: string;
  citations: AssessmentEvalCitationView[];
};

/** One success criterion's verdict on a completed Code run, with its resolved citations. */
export type CriterionVerdictView = {
  id: string;
  verdict: CriterionVerdict;
  rationale: string;
  citations: AssessmentEvalCitationView[];
};

/** One strength or concern of a completed run, with its resolved citations. */
export type AssessmentEvalClaimView = {
  text: string;
  citations: AssessmentEvalCitationView[];
};

/** A repository path the code eval did not read, linked to the file at the submitted head. */
export type AssessmentEvalPathView = EvalCitationLink & {
  path: string;
};

/** Whether an attempt's recording can be analysed yet, and why it never can if not; JSON-safe. */
export type RecordingEvalStamp = {
  /** False until the recording is finalized. */
  isStamped: boolean;
  /** Why the footage can't be judged at all: never recorded, consent too old, deleted, or too little of the clock recorded. */
  settleReason: AssessmentEvalSettleReason | null;
};

/** What every run shows whatever its status: the attempt, the model and the eval's scope. */
export type AssessmentEvalRunMeta = {
  runId: string;
  attempt: number;
  /** The model that actually served the judgement, null before one did. */
  modelId: string | null;
  providerSlug: string | null;
  promptVersion: number | null;
  /** Code eval only: the profile it was graded with, null before profiles. */
  codeProfile: CodeEvalProfileStamp | null;
  startedAt: Date | null;
  completedAt: Date | null;
  /** Code eval only: the merge base it diffed from. */
  baseSha: string | null;
  /** Code eval only: whether the diff overflowed the review budget. */
  wasTruncated: boolean;
  /** Code eval only: the paths left unread when the diff overflowed. */
  unreviewedPaths: AssessmentEvalPathView[];
};

/** A run queued or being judged. */
export type InFlightEvalRunView = AssessmentEvalRunMeta & {
  status: AssessmentEvalRunStatus.Pending | AssessmentEvalRunStatus.Running;
};

/** A run whose judgement verified, the only status that carries a level. */
export type CompletedEvalRunView = AssessmentEvalRunMeta & {
  status: AssessmentEvalRunStatus.Completed;
  level: number;
  levelLabel: string;
  summary: string;
  dimensions: AssessmentEvalDimensionView[];
  strengths: AssessmentEvalClaimView[];
  concerns: AssessmentEvalClaimView[];
  /** Code eval only: one verdict per pinned success criterion, null when none were pinned. */
  criteria: CriterionVerdictView[] | null;
  /** Whether the run was judged under an older contract than the eval runs today. */
  isPromptStale: boolean;
};

/** A run that ended without a verified result, with what went wrong. */
export type ErroredEvalRunView = AssessmentEvalRunMeta & {
  status:
    | AssessmentEvalRunStatus.CitationFailed
    | AssessmentEvalRunStatus.Failed;
  error: string;
};

/** A run settled without a judgement, with the sentence saying why. */
export type SettledEvalRunView = AssessmentEvalRunMeta & {
  status:
    | AssessmentEvalRunStatus.Skipped
    | AssessmentEvalRunStatus.NotAssessable;
  reason: string;
};

/** One eval run as the answer board shows it, narrowed by status. */
export type AssessmentEvalRunView =
  | InFlightEvalRunView
  | CompletedEvalRunView
  | ErroredEvalRunView
  | SettledEvalRunView;

/** One visible eval and its run on the submitted head, or null when it has not run. */
export type AssessmentEvalView = {
  eval: AssessmentEval;
  label: string;
  run: AssessmentEvalRunView | null;
};

/** Every visible eval of one assessment, judged on its submitted head. */
export type AssessmentEvalBoard = {
  /** The submitted head the runs judged, or null before the work is collected. */
  headSha: string | null;
  evals: AssessmentEvalView[];
};

/** A paragraph cut into its first sentence, which leads, and whatever follows it. */
export type LeadSentenceSplit = {
  lead: string;
  /** Null when the paragraph is a single sentence. */
  rest: string | null;
};

/** A strength or concern with its position in the judge's output, which ranking keeps as a tie-break. */
export type RankedEvalClaim = {
  position: number;
  claim: AssessmentEvalClaimView;
};

/** One citation on an eval report, with the id the evidence pane selects it by. */
export type EvalReportEvidence = {
  /** Positional and stable for a run: `d.<dimension>.<n>`, `c.<concern>.<n>` or `s.<strength>.<n>`. */
  id: string;
  citation: AssessmentEvalCitationView;
  /** The claim or dimension the citation backs, shown above it in the pane. */
  context: string;
};

/** One graded dimension on an eval report, with its rationale's first sentence as the takeaway. */
export type EvalReportDimension = {
  dimension: AssessmentEvalDimensionView;
  /** The rationale's first sentence leads the row; the rest shows once it opens. */
  rationale: LeadSentenceSplit;
  evidence: EvalReportEvidence[];
};

/** One strength or concern on an eval report, in ranked order. */
export type EvalReportFinding = {
  /** Its position in the judge's output, which its evidence ids are keyed by. */
  position: number;
  text: string;
  evidence: EvalReportEvidence[];
};

/** A completed run laid out for its report page: the verdict, ranked findings and every citation by id. */
export type EvalReport = {
  verdict: LeadSentenceSplit;
  dimensions: EvalReportDimension[];
  /** Weakest first. */
  concerns: EvalReportFinding[];
  /** Strongest first. */
  strengths: EvalReportFinding[];
  /** Every citation in reading order: concerns, dimensions, then strengths. */
  evidence: EvalReportEvidence[];
};

/** What an eval report says about how much of the submission a run saw. */
export type EvalScopeReading = {
  lines: string[];
  /** Whether the run saw too little for its level to be read at face value. */
  isNarrow: boolean;
};

/** One citation's evidence-pane content, drawn on the server and picked by id on the client. */
export type EvalEvidencePaneEntry = {
  id: string;
  content: ReactNode;
};

/** What every evidence chip on one eval report is drawn with. */
export type EvalEvidenceChipContext = {
  /** The citation the pane shows when nothing is selected, or null when the report cites none. */
  defaultEvidenceId: string | null;
  displayTimeZone: string;
};

/** A citation's short label for an evidence chip, and the full text behind it. */
export type EvalCitationChip = {
  label: string;
  fullLabel: string;
};

/** The stored columns of one run that its display view is built from. */
export type StoredEvalRunRecord = {
  id: string;
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  attempt: number;
  promptVersion: number | null;
  /** Code eval only: the profile's task type, null before profiles. */
  codeTaskType: CodeTaskType | null;
  profileVersion: number | null;
  modelId: string | null;
  providerSlug: string | null;
  level: number | null;
  summary: string | null;
  dimensions: StoredEvalDimension[] | null;
  strengths: StoredEvalFinding[] | null;
  concerns: StoredEvalFinding[] | null;
  criteria: StoredCriterionVerdict[] | null;
  baseSha: string | null;
  wasTruncated: boolean;
  unreviewedPaths: string[];
  error: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
};

/** One stored run, and everything its citations and links are resolved against. */
export type ToAssessmentEvalRunViewInput = {
  run: StoredEvalRunRecord;
  headSha: string;
  repositoryHtmlUrl: string | null;
  /** Every evidence key the run cites, by key. */
  resolutions: ReadonlyMap<string, AssessmentEvidenceResolution>;
};

/** The visible evals, and the run each has on the submitted head. */
export type ListAssessmentEvalTilesInput = {
  visible: readonly AssessmentEval[];
  runsByEval: ReadonlyMap<AssessmentEval, AssessmentEvalRunView>;
};

/** A run's eval, the contract version it was judged under, and a Code run's profile. */
export type IsEvalPromptStaleInput = {
  eval: AssessmentEval;
  promptVersion: number | null;
  codeTaskType: CodeTaskType | null;
  profileVersion: number | null;
};

/** A file on the assessment's repository at a commit, optionally at a line range. */
export type BuildEvalCodeCitationHrefInput = {
  repositoryHtmlUrl: string | null;
  headSha: string;
  path: string;
  lines: ChangedLineRange | null;
};

/** The answer board's re-runs in flight, the refusals, and the way to request one. */
export type EvalRerunState = {
  queuedEvals: readonly AssessmentEval[];
  rerunErrors: ReadonlyMap<AssessmentEval, string>;
  requestRerun: (assessmentEval: AssessmentEval) => void;
};

// /////////////////////////////////////////////
/* Cohort */
// /////////////////////////////////////////////

/** A run that carries a level, reduced to what a cohort cell and a state pill read. */
export type CompletedEvalRunState = {
  status: AssessmentEvalRunStatus.Completed;
  level: number;
  isPromptStale: boolean;
};

/** A run with no level, reduced to its status. */
export type UnscoredEvalRunState = {
  status: Exclude<AssessmentEvalRunStatus, AssessmentEvalRunStatus.Completed>;
};

/** A run reduced to what a cohort cell and a state pill read. */
export type EvalRunState = CompletedEvalRunState | UnscoredEvalRunState;

/** An eval and its run's state, or null when it has not run: all a state pill reads. */
export type ToEvalRunPillInput = {
  eval: AssessmentEval;
  run: EvalRunState | null;
};

/** One stored run of a collected assessment, reduced to what a cohort reads. */
export type EvalRunLevelRecord = {
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  level: number | null;
  promptVersion: number | null;
  codeTaskType: CodeTaskType | null;
  profileVersion: number | null;
};

/** One eval of one collected assessment, as a cohort table cell. */
export type EvalCellSummary = {
  eval: AssessmentEval;
  /** False when the eval is off for this assessment. */
  isVisible: boolean;
  /** Null when the eval is off, or visible but not run on the submitted head. */
  run: EvalRunState | null;
};

/** The table's eval columns, one assessment's visible evals, and its runs on the submitted head. */
export type ToEvalCellSummariesInput = {
  columns: readonly AssessmentEval[];
  visible: readonly AssessmentEval[];
  runs: readonly EvalRunLevelRecord[];
};

/** A run's status and stored level, to place in a distribution bucket. */
export type ToEvalDistributionBucketInput = {
  status: AssessmentEvalRunStatus;
  level: number | null;
};

/** How many of a cohort's runs of one eval ended at one status and level. */
export type EvalRunCount = {
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  level: number | null;
  count: number;
};

/** A cohort's grouped run counts, and how many collected assessments each eval is visible on. */
export type BucketEvalDistributionsInput = {
  collectedCount: number;
  visibleCounts: ReadonlyMap<AssessmentEval, number>;
  runCounts: readonly EvalRunCount[];
};

/** One eval's spread across a cohort: its levels, its not-scored buckets, and how many had it off. */
export type BriefEvalDistribution = {
  eval: AssessmentEval;
  label: string;
  counts: Record<EvalDistributionBucket, number>;
  /** Collected assessments this eval is not visible on. */
  offCount: number;
};

/** Every visible eval's spread, and the largest level count across them for a shared axis. */
export type BriefEvalDistributions = {
  collectedCount: number;
  panels: BriefEvalDistribution[];
  levelCountMax: number;
};

/** One collected assessment as a cohort table row, with a cell per eval column. */
export type BriefCohortRow = {
  assessment: AssessmentSummary;
  cells: EvalCellSummary[];
};

/** Newest collected first. */
export type CollectedCohortSort = {
  key: BriefCohortSortKey.Collected;
};

/** Candidate name, A to Z. */
export type NameCohortSort = {
  key: BriefCohortSortKey.Name;
};

/** One eval's level, highest first. */
export type EvalCohortSort = {
  key: BriefCohortSortKey.Eval;
  eval: AssessmentEval;
};

/** What a brief's collected-assessment table is sorted by. */
export type BriefCohortSort =
  | CollectedCohortSort
  | NameCohortSort
  | EvalCohortSort;

/** Cohort rows, and the sort to put them in. */
export type SortCohortRowsInput = {
  rows: readonly BriefCohortRow[];
  sort: BriefCohortSort;
};
