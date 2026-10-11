import type { ReactNode } from "react";
import type { z } from "zod/v4";
import type { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import type {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentFormat,
  CodeTaskType,
} from "@/lib/enums/assessments";
import type {
  AssessmentEval,
  AssessmentEvalMilestone,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  BriefCohortSortKey,
  CodeLineCitationRejection,
  CodeDimension,
  EvalCitationKind,
  EvalDistributionBucket,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import type { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import type { CriterionVerdict } from "@/lib/enums/success-criteria";
import type {
  AssessmentEvalRunRequestedEvent,
  CodeCitation,
  CodeCriterionAnswer,
  CodeLineCitation,
  CodeEvalAgentOutput,
  CodeTaskReferenceSnapshot,
  EvalUpstreamAttempts,
  EvidenceKeyCitation,
  StoredCodeEvalIssue,
  StoredCriterionVerdict,
  StoredEvalRunCoverage,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";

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

/** One run of a submitted head, as the chain order reads it. */
export type EvalChainRun = {
  runId: string;
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  attempt: number;
};

/** Every run of one submitted head, and the org the run events are keyed on. */
export type CreatedEvalRuns = {
  organizationId: string;
  runs: EvalChainRun[];
};

/** A submitted head's pinned evals and runs, read when one of its runs finishes. */
export type EvalChainState = {
  organizationId: string;
  /** The evals pinned onto the assessment at issue. */
  evals: AssessmentEval[];
  runs: EvalChainRun[];
};

/** Input to the upstream gate for one eval of a submitted head. */
export type AreEvalUpstreamsSettledInput = {
  eval: AssessmentEval;
  /** The evals pinned onto the assessment; an upstream not pinned is not waited on. */
  enabledEvals: readonly AssessmentEval[];
  runs: readonly EvalChainRun[];
};

/** Input to listing a submitted head's runs that can be requested now. */
export type ListRequestableEvalRunsInput = {
  evals: readonly AssessmentEval[];
  runs: readonly EvalChainRun[];
};

/** Input to building the event that requests one eval run. */
export type ToEvalRunRequestedEventInput = {
  run: Pick<EvalChainRun, "runId" | "eval" | "attempt">;
  organizationId: string;
};

/** The Inngest message that requests one eval run. */
export type EvalRunRequestedMessage = {
  id: string;
  name: typeof INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED;
  data: AssessmentEvalRunRequestedEvent;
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

/** What one attempt has spent of its eval's model cap, and what's left. */
export type EvalRunBudget = {
  spentNanoUsd: number;
  /** Negative once a call overshot the cap. */
  remainingNanoUsd: number;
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

/** How many issues one Code answer may hold, and how long each one's parts may be. */
export type CodeEvalIssueLimits = {
  maxIssues: number;
  titleMaxChars: number;
  detailMaxChars: number;
  maxCitations: number;
};

/** One citation of any kind an eval can store: a hunk, a line range, or an evidence key string. */
export type EvalCitation =
  | CodeCitation
  | CodeLineCitation
  | EvidenceKeyCitation;

// Good, partial and missed are weighted (a high-severity miss counts 2, a miss
// near the deadline 0.5); unknown, excluded and counted are plain incident counts.
/** How a Steering dimension's incidents counted toward its level. */
export type StoredEvalDimensionRate = {
  good: number;
  partial: number;
  missed: number;
  unknown: number;
  excluded: number;
  /** `(good + 0.5·partial) / (good + partial + missed)`, or null when nothing counted. */
  weightedScore: number | null;
  /** Incidents that came out good, partial or missed. */
  counted: number;
};

/** One dimension of a completed run, as stored in `dimensions` jsonb. */
export type StoredEvalDimension = {
  key: string;
  /** Null when too few incidents counted toward a Steering dimension to judge it. */
  level: number | null;
  rationale: string;
  citations: EvalCitation[];
  /** Steering only: the counts its level came from. */
  rate?: StoredEvalDimensionRate;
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
  /** A Code run's ordered issues; absent or null on every other eval. */
  issues?: StoredCodeEvalIssue[] | null;
  /** A Code run's verdict per pinned criterion; absent or null when it judged none. */
  criteria?: StoredCriterionVerdict[] | null;
  /** A Code run's profile; absent or null on every other eval. */
  codeProfile?: CodeEvalProfileStamp | null;
  /** A Steering run's evidence coverage; absent or null on every other eval. */
  coverage?: StoredEvalRunCoverage | null;
  /** A Steering run's narrative prompt version; absent or null on every other eval. */
  narrativePromptVersion?: number | null;
  /** The recording check version a Steering run's observed incidents carry; null when none was observed. */
  recordingPromptVersion?: number | null;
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

/** An issue whose citations all verified, each keeping its lines at head; ids come later. */
export type VerifiedCodeEvalIssue = Omit<StoredCodeEvalIssue, "id">;

/** The agent's output after verification, its issues carrying their cited lines. */
export type VerifiedCodeEvalAgentOutput = Omit<
  CodeEvalAgentOutput,
  "issues"
> & {
  issues: VerifiedCodeEvalIssue[];
};

/** The agent's output with bad citations dropped, and what was dropped. */
export type CodeLineCitationVerification = {
  output: VerifiedCodeEvalAgentOutput;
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

// /////////////////////////////////////////////
/* Milestones */
// /////////////////////////////////////////////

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

/** A Steering incident of the run, cited by its `X` key. */
export type IncidentEvidenceResolution = {
  kind: EvalCitationKind.Incident;
  key: string;
  incidentKind: EvalIncidentKind;
  startedAt: Date;
};

/** A point in a Steering incident's footage, cited by its `M:X3:01` key. */
export type MomentEvidenceResolution = {
  kind: EvalCitationKind.Moment;
  key: string;
  incidentKey: string;
  incidentKind: EvalIncidentKind;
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
  | IncidentEvidenceResolution
  | MomentEvidenceResolution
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
  | IncidentEvidenceResolution
  | MomentEvidenceResolution
  | UnresolvedEvidenceResolution;

/** One graded dimension of a completed run, in the order its eval defines. */
export type AssessmentEvalDimensionView = {
  /** The stored key, shown as the label when the catalog no longer defines it. */
  key: string;
  label: string;
  /** Null when there wasn't enough evidence to judge it, or while its eval is in calibration. */
  level: number | null;
  /** The anchored text of this level, or null with no level or a dimension the catalog no longer defines. */
  descriptor: string | null;
  rationale: string;
  citations: AssessmentEvalCitationView[];
  /** Steering only: the counts its level came from, shown even in calibration. */
  rate: StoredEvalDimensionRate | null;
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
  /** The results earlier attempts left before a re-run replaced them, newest first. */
  earlierAttempts: EvalRunAttemptSummary[];
  /** Whether an upstream eval this run read has been re-run since. */
  isUpstreamChanged: boolean;
  /** Steering only: the narrative and recording check versions it was judged under. */
  narrativePromptVersion: number | null;
  recordingPromptVersion: number | null;
  /** Steering only: the session record it read, null before it read one. */
  sessionRecordId: string | null;
  /** Which attempt of each upstream eval the run read; null when it read none. */
  upstreamAttempts: EvalUpstreamAttempts | null;
};

/** One replaced attempt of a run, as its report lists it. */
export type EvalRunAttemptSummary = {
  attempt: number;
  status: AssessmentEvalRunStatus;
  level: number | null;
  promptVersion: number | null;
  modelId: string | null;
  completedAt: Date | null;
};

/** A run queued or being judged. */
export type InFlightEvalRunView = AssessmentEvalRunMeta & {
  status: AssessmentEvalRunStatus.Pending | AssessmentEvalRunStatus.Running;
};

/** What every completed run shows, whether or not its eval is released. */
type CompletedEvalRunBase = AssessmentEvalRunMeta & {
  status: AssessmentEvalRunStatus.Completed;
  summary: string;
  dimensions: AssessmentEvalDimensionView[];
  strengths: AssessmentEvalClaimView[];
  concerns: AssessmentEvalClaimView[];
  /** Code eval only: one verdict per pinned success criterion, null when none were pinned. */
  criteria: CriterionVerdictView[] | null;
  /** Whether the run was judged under an older contract than the eval runs today. */
  isPromptStale: boolean;
  /** Steering only: how complete its evidence was, null on other evals and older runs. */
  coverage: StoredEvalRunCoverage | null;
  /** Steering only: the incidents it was judged on, empty on other evals. */
  incidents: EvalIncidentView[];
};

/** A completed run of a released eval, with its level. */
export type ReleasedEvalRunView = CompletedEvalRunBase & {
  isInCalibration: false;
  level: number;
  levelLabel: string;
};

// The view never carries the stored level, so nothing shows it by accident; only
// the inspector, scorecard and calibration-only disclosure read `calibrationLevels`.
/** A completed run of an eval still in calibration, with every level hidden. */
export type CalibratingEvalRunView = CompletedEvalRunBase & {
  isInCalibration: true;
  level: null;
  levelLabel: null;
};

/** A run whose judgement verified, the only status that can carry a level. */
export type CompletedEvalRunView = ReleasedEvalRunView | CalibratingEvalRunView;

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

/** One dimension's stored level on a run in calibration. */
export type EvalCalibrationDimensionLevel = {
  key: string;
  label: string;
  level: number | null;
};

/** The levels a run in calibration stored, which only the inspector shows. */
export type EvalCalibrationLevels = {
  level: number;
  dimensions: EvalCalibrationDimensionLevel[];
};

/** One visible eval and its run on the submitted head, or null when it has not run. */
export type AssessmentEvalView = {
  eval: AssessmentEval;
  label: string;
  run: AssessmentEvalRunView | null;
  /** The hidden levels of a completed run in calibration; null otherwise. */
  calibrationLevels: EvalCalibrationLevels | null;
  /** The first enabled upstream with no terminal run on the head, which a queued run waits for. */
  awaitingUpstream: AssessmentEval | null;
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
  /** Positional and stable for a run: `d.<dimension>.<n>`, `c.<concern>.<n>` or `s.<strength>.<n>`; an incident citation takes its incident's `x.<key>`. */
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
  /** Every citation the pane shows, in reading order: concerns, dimensions, then strengths. */
  evidence: EvalReportEvidence[];
  /** Steering only: every incident in key order, each one pane entry its citations share. */
  incidents: EvalReportIncident[];
};

/** One Steering incident on an eval report, selected by its `x.<key>` id. */
export type EvalReportIncident = {
  id: string;
  incident: EvalIncidentView;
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
  /** Steering only: the narrative and recording check versions it was judged under. */
  narrativePromptVersion: number | null;
  recordingPromptVersion: number | null;
  /** Code eval only: the profile's task type, null before profiles. */
  codeTaskType: CodeTaskType | null;
  profileVersion: number | null;
  modelId: string | null;
  providerSlug: string | null;
  /** Which attempt of each upstream eval the run read; null when it read none. */
  upstreamAttempts: EvalUpstreamAttempts | null;
  /** Steering only: the session record it read, null before it read one. */
  sessionRecordId: string | null;
  coverage: StoredEvalRunCoverage | null;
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
  earlierAttempts: EvalRunAttemptSummary[];
  /** The other runs on the same head, which an upstream re-run is read from. */
  headRuns: readonly EvalChainRun[];
  /** A Steering run's incidents for its current attempt; empty on other evals. */
  incidents: EvalIncidentView[];
};

/** A run's recorded upstream attempts, and the other runs on its head. */
export type IsEvalUpstreamChangedInput = {
  eval: AssessmentEval;
  upstreamAttempts: EvalUpstreamAttempts | null;
  headRuns: readonly EvalChainRun[];
};

/** The visible evals, and the run each has on the submitted head. */
export type ListAssessmentEvalTilesInput = {
  visible: readonly AssessmentEval[];
  runsByEval: ReadonlyMap<AssessmentEval, AssessmentEvalRunView>;
  calibrationLevelsByEval: ReadonlyMap<AssessmentEval, EvalCalibrationLevels>;
  /** Every run on the submitted head, which the upstream a queued run waits for is read from. */
  headRuns: readonly EvalChainRun[];
};

/** A run's eval, the contract version it was judged under, and a Code run's profile. */
export type IsEvalPromptStaleInput = {
  eval: AssessmentEval;
  promptVersion: number | null;
  narrativePromptVersion: number | null;
  recordingPromptVersion: number | null;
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
export type ReleasedEvalRunState = {
  status: AssessmentEvalRunStatus.Completed;
  isInCalibration: false;
  level: number;
  isPromptStale: boolean;
};

/** A completed run of an eval still in calibration, whose level stays hidden. */
export type CalibratingEvalRunState = {
  status: AssessmentEvalRunStatus.Completed;
  isInCalibration: true;
  isPromptStale: boolean;
};

/** A completed run, reduced to what a cohort cell and a state pill read. */
export type CompletedEvalRunState =
  | ReleasedEvalRunState
  | CalibratingEvalRunState;

/** A run with no level, reduced to its status. */
export type UnscoredEvalRunState = {
  status: Exclude<AssessmentEvalRunStatus, AssessmentEvalRunStatus.Completed>;
};

/** A run reduced to what a cohort cell and a state pill read. */
export type EvalRunState = CompletedEvalRunState | UnscoredEvalRunState;

/** What a manager's re-run button reads to name what the re-run will do. */
export type EvalRerunLabelInput = Pick<
  AssessmentEvalView,
  "eval" | "run" | "awaitingUpstream"
>;

/** An eval and its run's state, or null when it has not run: all a state pill reads. */
export type ToEvalRunPillInput = {
  eval: AssessmentEval;
  run: EvalRunState | null;
  /** The upstream a queued run waits for; always null in a cohort. */
  awaitingUpstream: AssessmentEval | null;
};

/** One stored run of a collected assessment, reduced to what a cohort reads. */
export type EvalRunLevelRecord = {
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  level: number | null;
  promptVersion: number | null;
  narrativePromptVersion: number | null;
  recordingPromptVersion: number | null;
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

/** A run's eval, status and stored level, to place in a distribution bucket. */
export type ToEvalDistributionBucketInput = {
  eval: AssessmentEval;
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
