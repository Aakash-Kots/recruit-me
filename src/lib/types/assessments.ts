import type {
  AssessmentAnswerCardVariant,
  AssessmentClockState,
  AssessmentCollectionReason,
  AssessmentDeadlineJob,
  AssessmentDetailSection,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentRepositoryStatus,
  AssessmentSetupChapter,
  AssessmentSetupMode,
  AssessmentSetupStep,
  AssessmentStartEligibility,
  AssessmentStatus,
  AssessmentTimeWindowKind,
  BriefCohortSegment,
  BriefFunnelOutcome,
  BriefReadinessCheck,
  BriefSection,
  CheckRunConclusion,
  CheckRunStatus,
  CodeTaskType,
  DashboardAudience,
  PullRequestCiVerdict,
  PullRequestReviewState,
  PullRequestSizeBucket,
  PullRequestState,
} from "@/lib/enums/assessments";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import type {
  CriterionVerdict,
  SuccessCriterionLintKind,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import type {
  AssessmentEvalCitationView,
  AssessmentEvalRunView,
  BriefCohortRow,
  BriefCohortSort,
  BriefEvalDistributions,
} from "@/lib/types/assessment-evals";
import type { GithubAccountType } from "@/lib/enums/github-app";
import type {
  AcceptAssessmentInput,
  AssessmentProvisioningProgress,
  CodeTaskReference,
  ConfirmAssessmentCollaboratorInput,
  DeclineAssessmentInput,
  FollowUpQuestionSnapshot,
  RetryAssessmentProvisioningInput,
  SimulationExercise,
  StartAssessmentInput,
  RoleAssessmentSuccessCriterion,
  SubmitAssessmentInput,
  SuccessCriteriaSuggestionOutput,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { AssessmentAiSpend, CandidateAiKey } from "@/lib/types/ai-keys";
import type { ActionResult } from "@/lib/types/api";
import type { AssessmentRecordingConsent } from "@/lib/types/assessment-recordings";
import type {
  AvailableWorkingWithAi,
  WorkingWithAi,
} from "@/lib/types/capture-query";
import type { CompanyContextHit } from "@/lib/types/company-context";
import type {
  AssessmentFollowUpSummary,
  PinnedFollowUpSummary,
} from "@/lib/types/assessment-follow-ups";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import type { StatusTone } from "@/lib/enums/status";
import type {
  CandidateSimulationExercise,
  SimulationCallRecordingConsent,
  SimulationDisclosure,
} from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The company name is interpolated at render rather than stored, so one entry
// serves every workspace.
/** One version of what a candidate is told the company will and will not see. */
export type AssessmentVisibilityDisclosure = {
  version: number;
  seen: readonly string[];
  notSeen: readonly string[];
};

/** What GitHub says about a repository offered as a template. */
export type TemplateRepositoryCheck = {
  /** GitHub's own casing, which is what provisioning must later call. */
  fullName: string;
  ownerLogin: string;
  isPrivate: boolean;
  defaultBranch: string;
};

// The six milestone timestamps, exactly the set the disclosure promises the
// company can see. Null until the milestone is reached.
/** When each stage of an assessment happened. */
export type AssessmentMilestones = {
  invitedAt: Date;
  acceptedAt: Date | null;
  startedAt: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
  closedAt: Date | null;
};

/** The provisioned repository as either dashboard renders it. */
export type AssessmentRepositoryView = {
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  status: AssessmentRepositoryStatus;
};

/** A code assessment's kind: it always names where the code is written. */
export type CodeAssessmentKindFields = {
  kind: AssessmentKind.Code;
  environment: AssessmentEnvironment;
};

/** A simulation's kind: it has no environment, because no code is written. */
export type SimulationAssessmentKindFields = {
  kind: AssessmentKind.Simulation;
  environment: null;
};

/** What an assessment is, with the environment only a code assessment has; narrow on `kind`. */
export type AssessmentKindFields =
  | CodeAssessmentKindFields
  | SimulationAssessmentKindFields;

/** The kind and environment columns as a row reads them back. */
export type StoredAssessmentKindColumns = {
  kind: string;
  environment: string | null;
};

// Picked field by field so grader-only columns, the task type and its
// reference, can never reach a candidate payload.
/** The columns a candidate's kind fields are read from. */
export type StoredCandidateKindColumns = StoredAssessmentKindColumns & {
  disclosureVersion: number | null;
  screenRecordingRequired: boolean;
  recordingConsentVersion: number | null;
  successCriteria: SuccessCriterionSnapshot | null;
  exercises: SimulationExercise[] | null;
};

/** What one code task type needs from the company and offers in the setup wizard. */
export type CodeTaskTypePolicy = {
  label: string;
  /** One line on what the candidate is asked to do, as the task type card says it. */
  description: string;
  /** What the type needs before it can go active, as the card's second line says it. */
  requirementHint: string;
  /** Whether the candidate must start from a template repository. */
  needsTemplateRepository: boolean;
  /** Whether the grader reference must be filled in before it can go active. */
  needsReference: boolean;
  /** The sentence the code reviewer and Suggest read about the task. */
  promptDescription: string;
};

/** What one assessment kind allows, read wherever a surface differs by kind. */
export type AssessmentKindPolicy = {
  label: string;
  /** One line on what the candidate does, as the Type step's card says it. */
  description: string;
  /** The evals an attempt of this kind can pin; issue drops the rest. */
  evals: readonly AssessmentEval[];
  /** The streams a work-session take of this kind may upload; the rest are refused. */
  workSessionStreams: readonly AssessmentRecordingStream[];
  /** The setup wizard's steps when creating one, in order. */
  setupSteps: readonly AssessmentSetupStep[];
  /** The answer board sections this kind can show, in page order. */
  detailSections: readonly AssessmentDetailSection[];
};

/** Which setup wizard's steps to list: creating or editing, and for which kind. */
export type ListAssessmentSetupStepsInput = {
  kind: AssessmentKind;
  mode: AssessmentSetupMode;
  /** The draft's task type; null reads as General, which has no reference to write. */
  codeTaskType: CodeTaskType | null;
};

/** One page of the setup flow and the setup steps it asks, in order. */
export type AssessmentSetupChapterLayout = {
  chapter: AssessmentSetupChapter;
  steps: readonly AssessmentSetupStep[];
};

/** One problem found parsing a role assessment's settings, as Zod reports it. */
export type AssessmentSettingsIssue = {
  path: readonly PropertyKey[];
  message: string;
};

/** The settings problems, and the step and step list of the setup wizard checking them. */
export type FindAssessmentSetupStepErrorInput = {
  issues: readonly AssessmentSettingsIssue[];
  step: AssessmentSetupStep;
  steps: readonly AssessmentSetupStep[];
};

/** One assessment as the business list and role candidate timeline render it. */
export type AssessmentSummary = AssessmentKindFields & {
  id: string;
  roleCandidateId: string;
  status: AssessmentStatus;
  /** The role assessment this attempt was issued from. */
  roleAssessmentId: string;
  briefTitle: string;
  /** The role assessment version pinned when the attempt was issued. */
  roleAssessmentVersion: number;
  /** The role assessment's time budget, so active time can be read against it. */
  expectedHours: number;
  candidateName: string;
  /** Take-home or timed, pinned from the role assessment when the attempt was issued. */
  format: AssessmentFormat;
  dueAt: Date | null;
  /** The instant a timed assessment must be started by; null for a take-home or before accept. */
  startBy: Date | null;
  isOverdue: boolean;
  /** Who collected the submission; null before it is collected. */
  collectionReason: AssessmentCollectionReason | null;
  /** Null for a legacy assessment issued before invitations had an expiry. */
  invitationExpiresAt: Date | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  milestones: AssessmentMilestones;
  updatedAt: Date;
};

/** Everything the business assessment detail page reads. */
export type AssessmentBusinessDetail = AssessmentKindFields & {
  id: string;
  roleCandidateId: string;
  candidateProfileId: string;
  status: AssessmentStatus;
  roleAssessmentId: string;
  briefTitle: string;
  roleAssessmentVersion: number;
  /** The role assessment's time budget, or null when its row is gone. */
  expectedHours: number | null;
  candidateName: string;
  candidateImage: string | null;
  disclosureVersion: number | null;
  /** Take-home or timed, pinned from the role assessment when the attempt was issued. */
  format: AssessmentFormat;
  dueAt: Date | null;
  /** The instant a timed assessment must be started by; null for a take-home or before accept. */
  startBy: Date | null;
  isOverdue: boolean;
  /** The default branch's head at submit, or null before submission. */
  submissionHeadSha: string | null;
  /** Whether the submitted head is the platform's baseline, so the candidate pushed nothing. */
  isEmptySubmission: boolean;
  /** Who collected the submission; null before it is collected. */
  collectionReason: AssessmentCollectionReason | null;
  /** Commits the server received after a timed deadline, inside the grace. */
  afterDeadlineCommitCount: number;
  provisioningError: string | null;
  milestones: AssessmentMilestones;
  repository: AssessmentRepositoryView | null;
  /** Null for a legacy assessment issued before invitations had an expiry. */
  invitation: AssessmentInvitationView | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  /** The role the role candidate sits in. */
  roleId: string;
  roleName: string;
  /** The follow-up pinned at issue; null when the attempt has none. */
  pinnedFollowUp: PinnedFollowUpSummary | null;
  /** The recorded follow-up the submission opened; null before submit or when none was pinned. */
  followUp: AssessmentFollowUpSummary | null;
  /** Whether the attempt was pinned at issue to record the candidate's screen. */
  isRecordingRequired: boolean;
  /** What the candidate's AI key has spent; null when the attempt gives out none. */
  aiSpend: AssessmentAiSpend | null;
  /** The success criteria pinned at issue; null when none were set. */
  successCriteria: SuccessCriterionSnapshot | null;
  /** The task type pinned at issue; null on a simulation or an attempt issued before task types. */
  codeTaskType: CodeTaskType | null;
};

/** Input to lay an assessment's current deadline out as a time bar. */
export type BuildAssessmentTimeWindowInput = {
  assessment: Pick<
    AssessmentSummary,
    "status" | "format" | "milestones" | "dueAt" | "invitationExpiresAt"
  >;
  /** When each counted pull request was opened, in any order. */
  pullRequestOpenedAts: readonly Date[];
  now: Date;
};

/** An assessment's deadline window, with a marker for now or for the submission. */
export type AssessmentTimeWindow = {
  kind: AssessmentTimeWindowKind;
  /** A timed window runs from Start to time-up rather than from acceptance to the due date. */
  format: AssessmentFormat;
  startAt: Date;
  endAt: Date;
  /** Now while the window runs, the submission once it is delivered. */
  markerAt: Date;
  /** How far along the window the marker sits, clamped to 0–1. */
  elapsedFraction: number;
  /** Whether the marker is past the end: overdue, or delivered late. */
  isOverrun: boolean;
  /** Where each pull request was opened along the window, clamped to 0–1, ascending. */
  pullRequestFractions: number[];
  /** The day of the window the marker falls on, counting from 1. */
  dayNumber: number;
  dayCount: number;
};

/** One pinned success criterion with the code review's verdict on it. */
export type OutcomeCriterionRow = {
  id: string;
  text: string;
  priority: SuccessCriterionPriority;
  verdict: CriterionVerdict;
  /** Empty when the reviewer never answered it. */
  rationale: string;
  citations: AssessmentEvalCitationView[];
};

/** The Outcomes card: one line saying why it is empty, or the graded tallies and every criterion. */
export type OutcomesReading =
  | {
      variant: AssessmentAnswerCardVariant.Pending;
      pill: AssessmentSectionPill;
      note: string;
    }
  | {
      variant: AssessmentAnswerCardVariant.Content;
      pill: AssessmentSectionPill;
      answer: string;
      /** One per priority that has criteria, such as "Must 4/5 · 1 partly". */
      tallies: AssessmentSectionPill[];
      /** How many could not be verified; null when every one was. */
      footnote: string | null;
      /** In pinned order. */
      rows: OutcomeCriterionRow[];
    };

/** What describing a code attempt's success criteria outcomes reads. */
export type DescribeOutcomesInput = {
  successCriteria: SuccessCriterionSnapshot | null;
  /** The Code eval's run; null when none was queued. */
  codeRun: AssessmentEvalRunView | null;
  /** Whether the attempt is still with the candidate, so a missing run is still to come. */
  isStillWorking: boolean;
};

/** What decides which sections of the assessment detail page render. */
export type ListAssessmentDetailSectionsInput = {
  workingWithAi: AvailableWorkingWithAi | null;
  /** Whether the attempt was pinned to record its work session. */
  isRecordingRequired: boolean;
  /** Whether a follow-up is open, or pinned to open once the attempt is submitted. */
  hasFollowUp: boolean;
};

/** What describing an assessment's delivery reads. */
export type DescribeDeliveryInput = {
  status: AssessmentStatus;
  format: AssessmentFormat;
  /** Who collected the submission; null before it is collected. */
  collectionReason: AssessmentCollectionReason | null;
  timeWindow: AssessmentTimeWindow | null;
  /** The commit the candidate submitted, or null before submission. */
  submittedCommit: AssessmentSubmittedCommitView | null;
  /** Whether that commit is the baseline, so nothing was pushed. */
  isEmptySubmission: boolean;
};

/** The final commit an assessment was submitted at, linked to GitHub. */
export type AssessmentSubmittedCommitView = {
  sha: string;
  htmlUrl: string;
};

/** What a Start stamped: the clock's start and the deadline it runs to. */
export type StartedAssessment = {
  startedAt: Date;
  dueAt: Date;
};

/** What judging whether a candidate can press Start reads. */
export type ResolveStartEligibilityInput = {
  /** A job simulation has no repository to wait on. */
  kind: AssessmentKind;
  status: AssessmentStatus;
  startBy: Date | null;
  /** Null when no repository row has been recorded yet. */
  repositoryStatus: AssessmentRepositoryStatus | null;
  /** The attempt was pinned to record its screen and mic at issue. */
  isRecordingRequired: boolean;
  /** A work-session take is capturing now. */
  isRecordingLive: boolean;
  now: Date;
};

/** What a submission recorded, so a caller can echo it without a second read. */
export type SubmittedAssessment = {
  submittedAt: Date;
  /** The collected commit; null for a job simulation, which has no repository. */
  submissionHeadSha: string | null;
  collectionReason: AssessmentCollectionReason;
};

/** What deciding whether a woken deadline job collects the work reads. */
export type ResolveDeadlineCollectionInput = {
  status: AssessmentStatus;
  format: AssessmentFormat;
  collectionReason: AssessmentCollectionReason | null;
  rowDueAt: Date | null;
  /** The deadline the job was scheduled for, from its event. */
  eventDueAt: Date;
  now: Date;
};

/** What deciding whether a woken start-window job expires the row reads. */
export type ResolveUnstartedExpiryInput = {
  status: AssessmentStatus;
  format: AssessmentFormat;
  rowStartBy: Date | null;
  /** The start-by the job was scheduled for, from its event. */
  eventStartBy: Date;
  now: Date;
};

/** A timed row whose job should have closed it by now, and the instant it keys on. */
export type StuckTimedAssessment =
  | {
      assessmentId: string;
      job: AssessmentDeadlineJob.EnforceDeadline;
      dueAt: Date;
    }
  | {
      assessmentId: string;
      job: AssessmentDeadlineJob.ExpireUnstarted;
      startBy: Date;
    };

/** A timed deadline and the instant the server received a push. */
export type IsCommitAfterDeadlineInput = {
  /** ISO; null for a take-home or a timed row that has not started. */
  timedDueAt: string | null;
  /** Null when the commit arrived by reconcile, with no delivery to time it. */
  receivedAt: Date | null;
};

/** A submitted head and the platform's last commit before the candidate's. */
export type IsEmptySubmissionInput = {
  submissionHeadSha: string | null;
  /** Null when the baseline is unknown, which never reads as empty. */
  baselineSha: string | null;
};

/** The short status an answer card shows in its corner. */
export type AssessmentSectionPill = {
  tone: StatusTone;
  label: string;
};

/** An assessment's delivery as the delivered card's pill and its opening sentence. */
export type DeliveryReading = {
  headline: string;
  pill: AssessmentSectionPill;
};

/** One assessment as the candidate list renders it. */
export type AssessmentCandidateSummary = {
  id: string;
  status: AssessmentStatus;
  workspaceName: string;
  briefTitle: string;
  kind: AssessmentKind;
  /** Take-home or timed, pinned from the role assessment when the attempt was issued. */
  format: AssessmentFormat;
  /** A timed attempt's clock once started; null for a take-home. */
  timeLimitMinutes: number | null;
  dueAt: Date | null;
  /** The instant a timed assessment must be started by; null for a take-home or before accept. */
  startBy: Date | null;
  isOverdue: boolean;
  invitedAt: Date;
};

// Priority stays on the server: a candidate who knows which criteria are
// nice to have skips them.
/** One pinned success criterion as a candidate reads it. */
export type CandidateSuccessCriterion = {
  id: string;
  text: string;
};

/** What a coding task's candidate page reads that a simulation's does not. */
export type CodeCandidateAssessmentFields = CodeAssessmentKindFields & {
  /** The disclosure the candidate is shown before accepting. */
  disclosure: AssessmentVisibilityDisclosure;
  /** What the candidate agrees to when the attempt records its screen; null when it does not. */
  recordingConsent: AssessmentRecordingConsent | null;
  /** What the reviewer checks, in the author's order; empty when the attempt pinned none. */
  successCriteria: CandidateSuccessCriterion[];
};

// The persona, hidden facts, resolution and must-dos stay on the server: the
// exercise arrives as the candidate projection only.
/** What a job simulation's candidate page reads that a coding task's does not. */
export type SimulationCandidateAssessmentFields =
  SimulationAssessmentKindFields & {
    disclosure: SimulationDisclosure;
    /** Always present: every simulation call is recorded. */
    recordingConsent: SimulationCallRecordingConsent;
    simulation: CandidateSimulationExercise;
  };

// Never carries anything from the workspace side: not the role candidate, the stage,
// notes, or any score.
/** Everything the candidate assessment page reads; narrow on `kind`. */
export type AssessmentCandidateDetail = (
  | CodeCandidateAssessmentFields
  | SimulationCandidateAssessmentFields
) & {
  id: string;
  status: AssessmentStatus;
  workspaceName: string;
  briefTitle: string;
  briefBody: string;
  expectedHours: number;
  deadlineDays: number;
  dueAt: Date | null;
  isOverdue: boolean;
  /** Null for a legacy assessment issued before invitations had an expiry. */
  invitationExpiresAt: Date | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  /** Take-home or timed, pinned from the role assessment when the attempt was issued. */
  format: AssessmentFormat;
  /** Minutes of working time from Start, pinned at issue; null for a take-home. */
  timeLimitMinutes: number | null;
  /** The start window pinned at issue; null means the invitation expiry. */
  startWindowHours: number | null;
  /** The instant a timed assessment must be started by, stamped at accept. */
  startBy: Date | null;
  /** When the candidate pressed Start on a timed assessment; null before, and for a take-home. */
  startedAt: Date | null;
  /** Whether the attempt records the candidate's screen while it runs, pinned at issue. */
  isScreenRecorded: boolean;
  submittedAt: Date | null;
  /** Who collected the submission; null before it is collected. */
  collectionReason: AssessmentCollectionReason | null;
  /** Whether Start can be pressed now, judged when the page was read. */
  startEligibility: AssessmentStartEligibility;
  /** Whether the candidate has linked a GitHub account they can be invited with. */
  hasLinkedGithub: boolean;
  // A flag rather than the message: the error is GitHub's text, meant for the workspace.
  /** Whether the last repository setup run gave up, leaving the assessment accepted. */
  hasProvisioningFailed: boolean;
  /** The default branch's head at submit, or null before submission. */
  submissionHeadSha: string | null;
  repository: AssessmentRepositoryView | null;
  /** The follow-up pinned at issue, told before accepting; null when the attempt has none. */
  pinnedFollowUp: PinnedFollowUpSummary | null;
  /** What the follow-up records, shown beside the disclosure; null when the attempt has none. */
  followUpDisclosure: AssessmentVisibilityDisclosure | null;
  /** The follow-up the submission opened; null before submit or when none was pinned. */
  followUp: AssessmentFollowUpSummary | null;
  /** The AI providers the workspace pays for on this attempt, empty when none. */
  aiKeyProviders: AiKeyProvider[];
  /** The candidate's AI key while it works; null before Start, after submission, or when none is given. */
  aiKey: CandidateAiKey | null;
};

/** A coding task's candidate detail. */
export type CodeAssessmentCandidateDetail = Extract<
  AssessmentCandidateDetail,
  { kind: AssessmentKind.Code }
>;

/** A job simulation's candidate detail. */
export type SimulationAssessmentCandidateDetail = Extract<
  AssessmentCandidateDetail,
  { kind: AssessmentKind.Simulation }
>;

// Each takes the action's input and resolves to its envelope, so the server
// actions fit as they are and the dev demo can stand in fakes.
/** The server actions a candidate's assessment screens call. */
export type CandidateAssessmentActions = {
  acceptInvitation: (
    input: AcceptAssessmentInput,
  ) => Promise<ActionResult<unknown>>;
  declineInvitation: (
    input: DeclineAssessmentInput,
  ) => Promise<ActionResult<unknown>>;
  retryProvisioning: (
    input: RetryAssessmentProvisioningInput,
  ) => Promise<ActionResult<unknown>>;
  /** Resolves true once GitHub lists the candidate as a collaborator. */
  confirmGithubInvite: (
    input: ConfirmAssessmentCollaboratorInput,
  ) => Promise<ActionResult<boolean>>;
  startTimed: (input: StartAssessmentInput) => Promise<ActionResult<unknown>>;
  submitWork: (input: SubmitAssessmentInput) => Promise<ActionResult<unknown>>;
};

/** A proposed move between two assessment statuses. */
export type AssessmentTransition = {
  from: AssessmentStatus;
  to: AssessmentStatus;
};

/** The parts a deterministic assessment repository name is built from. */
export type BuildRepositoryNameInput = {
  briefTitle: string;
  candidateLogin: string;
  assessmentId: string;
};

// Everything the provisioning workflow needs, resolved once so no later step
// re-reads the same tables. All strings, so it crosses a step boundary intact.
/** What the provisioning workflow resolves before it touches GitHub. */
export type AssessmentProvisioningContext = {
  assessmentId: string;
  organizationId: string;
  /** The `github_app_installation` row id, for the repository record. */
  installationRowId: string;
  /** GitHub's numeric installation id, for minting a token. */
  installationId: string;
  accountLogin: string;
  accountType: GithubAccountType;
  candidateLogin: string;
  /** The deterministic bare repository name, without the owner. */
  repositoryName: string;
  templateRepositoryFullName: string | null;
  briefTitle: string;
  briefBody: string;
  /** The criteria pinned at issue, without their priorities, for a blank repository's README. */
  successCriteria: CandidateSuccessCriterion[];
  environment: AssessmentEnvironment;
  /** Take-home or timed, which decides the invite permission and the final status. */
  format: AssessmentFormat;
  /** The due date as an ISO string, since the context crosses an Inngest step boundary. */
  dueAt: string | null;
  /** A timed assessment's start deadline as an ISO string; null for a take-home. */
  startBy: string | null;
  /** A timed assessment's working minutes from Start; null for a take-home. */
  timeLimitMinutes: number | null;
  /** The disclosure the candidate accepted, which bounds what committed capture registers. */
  disclosureVersion: AssessmentDisclosureVersion;
};

/** What a blank repository's README is written from. */
export type BuildBriefReadmeInput = {
  briefTitle: string;
  briefBody: string;
  successCriteria: CandidateSuccessCriterion[];
};

/** The capture settings commit provisioning wrote, and which hook set it carries. */
export type CommittedCaptureSettings = {
  sha: string;
  version: number;
};

/** What creating the assessment repository returns to the steps that follow. */
export type AssessmentRepositoryProvisionResult = {
  githubRepoId: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  baselineSha: string | null;
  /** True when the repository was generated from a template, so it needs no README. */
  wasTemplated: boolean;
};

/** What decides which steps a provisioning run takes. */
export type BuildAssessmentProvisioningStepsInput = {
  environment: AssessmentEnvironment;
  /** A templated repository brings its own README, so no brief is written. */
  isTemplated: boolean;
};

/** What the repository setup screen knows about the provisioning run right now. */
export type AssessmentProvisioningFeed = {
  /** Null until the run reports its first step. */
  progress: AssessmentProvisioningProgress | null;
  /** True once the stream closed without the run finishing, so a retry is offered. */
  isStalled: boolean;
  /** Listen again, as after a retry was sent. */
  reconnect: () => void;
};

/** Which assessment's provisioning run a feed follows. */
export type UseAssessmentProvisioningFeedInput = {
  assessmentId: string;
  environment: AssessmentEnvironment;
};

/** A hook that feeds the setup screen: the server's stream, or the dev demo's simulation. */
export type UseAssessmentProvisioningFeed = (
  input: UseAssessmentProvisioningFeedInput,
) => AssessmentProvisioningFeed;

/** How one provisioning step reads on the setup screen. */
export type AssessmentProvisioningStepCopy = {
  label: string;
  detail: string;
};

// /////////////////////////////////////////////
/* Activity ingestion types */
// /////////////////////////////////////////////

// Everything a delivery handler or reconcile needs to act on one repository,
// resolved in one join. All strings, so it crosses a step boundary intact.
/** What an activity handler resolves before it touches GitHub or the database. */
export type AssessmentActivityContext = {
  assessmentId: string;
  assessmentRepositoryId: string;
  /** GitHub's numeric installation id, for minting a token. */
  installationId: string;
  ownerLogin: string;
  repositoryName: string;
  defaultBranch: string;
  candidateGithubLogin: string;
  baselineSha: string | null;
  /** The committed capture settings commit, or null when capture is not committed. */
  captureSettingsSha: string | null;
  /** A started timed row's deadline as ISO; null for a take-home or before Start. */
  timedDueAt: string | null;
};

// What a reconcile needs to know about what is already stored: which refs to
// walk, and which rows never got their stats.
/** One stored pull request, reduced to what the reconcile reads. */
export type AssessmentPullRequestRef = {
  number: number;
  headRef: string;
  changedFileCount: number;
  commitCount: number;
};

// ISO strings rather than Dates: this crosses an Inngest step boundary, where a
// Date arrives back as a string anyway.
/** Where an incremental commit walk restarts, and where the baseline sits. */
export type AssessmentCommitWatermark = {
  /** Null means walk the whole history, which is what anchors the baseline. */
  since: string | null;
  baselineCommittedAt: string | null;
};

/** One commit as the mapper produces it, before it is written. */
export type IngestedAssessmentCommit = {
  sha: string;
  message: string;
  authoredAt: Date;
  committedAt: Date;
  additions: number;
  deletions: number;
  changedFileCount: number | null;
  isCandidateAuthored: boolean;
  isBaseline: boolean;
  isMergeCommit: boolean;
  /** Pushed at or after a timed deadline, by the server's receipt of the push. */
  isAfterDeadline: boolean;
};

// Null when the source object carried none: `pulls.list` returns a summary
// without them, and a reconcile must leave stored numbers alone rather than zero
// them.
/** The size fields a full pull request object carries. */
export type IngestedPullRequestStats = {
  additions: number;
  deletions: number;
  changedFileCount: number;
  commitCount: number;
};

/** One pull request as the mapper produces it, before it is written. */
export type IngestedAssessmentPullRequest = {
  number: number;
  title: string;
  body: string | null;
  state: PullRequestState;
  isDraft: boolean;
  headSha: string;
  headRef: string;
  stats: IngestedPullRequestStats | null;
  openedAt: Date;
  mergedAt: Date | null;
  closedAt: Date | null;
  githubUpdatedAt: Date;
};

/** One submitted review as the mapper produces it, before it is written. */
export type IngestedAssessmentPullRequestReview = {
  githubReviewId: string;
  pullRequestNumber: number;
  reviewerLogin: string;
  state: PullRequestReviewState;
  body: string | null;
  submittedAt: Date;
};

/** One check run as the mapper produces it, before it is written. */
export type IngestedAssessmentCheckRun = {
  githubCheckRunId: string;
  headSha: string;
  name: string;
  status: CheckRunStatus;
  conclusion: CheckRunConclusion | null;
  startedAt: Date | null;
  completedAt: Date | null;
  htmlUrl: string | null;
};

// /////////////////////////////////////////////
/* Metric types */
// /////////////////////////////////////////////

/** One line-count band of the pull request size distribution. */
export type AssessmentPullRequestSizeBand = {
  bucket: PullRequestSizeBucket;
  /** The lowest line count in this band; the band runs up to the next one's. */
  minLines: number;
  label: string;
};

// The exclusion flags one predicate reads, so the code-shape metrics and the
// workbench coverage read can never disagree on what counts as candidate work.
/** Whether a commit is the candidate's own work: authored by them, not template, not a merge. */
export type CountedCommitFlags = {
  isCandidateAuthored: boolean;
  isBaseline: boolean;
  isMergeCommit: boolean;
};

/** The commit fields the metrics read, including the three exclusion flags. */
export type AssessmentCommitMetric = CountedCommitFlags & {
  additions: number;
  deletions: number;
};

/** The pull request fields the metrics read. */
export type AssessmentPullRequestMetric = {
  state: PullRequestState;
  isDraft: boolean;
  additions: number;
  deletions: number;
  changedFileCount: number;
  commitCount: number;
  openedAt: Date;
  ciVerdict: PullRequestCiVerdict;
};

/** The review fields the metrics read. */
export type AssessmentReviewMetric = {
  state: PullRequestReviewState;
  /** A review the candidate left on their own pull request is not feedback. */
  isCandidateAuthored: boolean;
};

/** Everything the metric computation reads, and nothing it does not. */
export type ComputeAssessmentMetricsInput = {
  commits: readonly AssessmentCommitMetric[];
  pullRequests: readonly AssessmentPullRequestMetric[];
  reviews: readonly AssessmentReviewMetric[];
  acceptedAt: Date | null;
  submittedAt: Date | null;
};

// Counts are 0 when nothing matched; anything with a denominator or an extremum
// is null, because "wrote no code" and "we have no data" are different answers.
/** The computed shape of a candidate's work, as both dashboards render it. */
export type AssessmentMetrics = {
  pullRequestCount: number;
  mergedPullRequestCount: number;
  meanPullRequestSize: number | null;
  medianPullRequestSize: number | null;
  pullRequestSizeBuckets: Record<PullRequestSizeBucket, number>;
  meanFilesPerPullRequest: number | null;
  meanCommitsPerPullRequest: number | null;
  commitCount: number;
  totalAdditions: number;
  totalDeletions: number;
  meanCommitSize: number | null;
  largestCommitSize: number | null;
  reviewCount: number;
  changesRequestedCount: number;
  /** An unrounded fraction, formatted at render. */
  ciPassRate: number | null;
  /** How many pull requests the pass rate is over, so the tile can say so. */
  ciRatedPullRequestCount: number;
  daysFromAcceptToFirstPullRequest: number | null;
  daysFromAcceptToSubmit: number | null;
};

// /////////////////////////////////////////////
/* Dashboard read models */
// /////////////////////////////////////////////

/** One check run at a pull request's head, as the checks list renders it. */
export type AssessmentCheckRunView = {
  name: string;
  status: CheckRunStatus;
  conclusion: CheckRunConclusion | null;
  htmlUrl: string | null;
};

/** A check run before the latest-per-name rule has picked a winner. */
export type AssessmentCheckRunCandidate = AssessmentCheckRunView & {
  /** Compared numerically: a re-run has a greater id and no completion time yet. */
  githubCheckRunId: string;
  headSha: string;
};

/** One pull request row, which only the business ever sees. */
export type AssessmentPullRequestView = {
  number: number;
  title: string;
  htmlUrl: string;
  state: PullRequestState;
  isDraft: boolean;
  additions: number;
  deletions: number;
  changedFileCount: number;
  commitCount: number;
  reviewCount: number;
  changesRequestedCount: number;
  ciVerdict: PullRequestCiVerdict;
  checkRuns: readonly AssessmentCheckRunView[];
  openedAt: Date;
  mergedAt: Date | null;
};

// The disclosure a candidate accepted under decides what this may carry, so it
// is a version-tagged union rather than one optional-laden shape. Adding V2 makes
// every reader narrow, and makes the builder's switch stop compiling.
/** What both dashboards show under disclosure version 1. */
export type AssessmentDashboardV1 = {
  disclosureVersion: AssessmentDisclosureVersion.V1;
  /** False before a repository exists, so the tiles render dashes not an error. */
  hasActivity: boolean;
  metrics: AssessmentMetrics;
};

// Every version past V1 keeps V1's fields and adds what the candidate agreed
// to capture about how they worked with AI, read from the capture layers.
/** The dashboard an assessment accepted under any behavioral disclosure renders. */
export type AssessmentDashboardBehavioral = {
  disclosureVersion: Exclude<
    AssessmentDisclosureVersion,
    AssessmentDisclosureVersion.V1
  >;
  hasActivity: boolean;
  metrics: AssessmentMetrics;
  workingWithAi: WorkingWithAi;
};

/** What a dashboard loader returns, tagged by the disclosure it was built under. */
export type AssessmentDashboard =
  | AssessmentDashboardV1
  | AssessmentDashboardBehavioral;

// /////////////////////////////////////////////
/* Clock and invitation types */
// /////////////////////////////////////////////

/** The lifecycle facts a clock reads off an assessment row. */
export type AssessmentLifecycleFacts = {
  status: AssessmentStatus;
  dueAt: Date | null;
  startBy: Date | null;
};

/** The invitation facts a clock reads, when an invitation exists. */
export type AssessmentInvitationFacts = {
  expiresAt: Date;
};

/** What `resolveAssessmentClock` reads: lifecycle, invitation, and the instant to judge against. */
export type AssessmentClockInput = {
  assessment: AssessmentLifecycleFacts;
  invitation: AssessmentInvitationFacts | null;
  now: Date;
};

/** An instant to round up to the next whole hour, in a given zone. */
export type RoundUpToZonedHourInput = {
  instant: Date;
  timeZone: string;
};

/** A deadline and the instant to judge it against. */
export type IsDeadlinePassedInput = {
  deadline: Date;
  now: Date;
};

/** A `dueAt` to check against the enforcement cutoff. */
export type IsDeadlineEnforcedInput = {
  dueAt: Date;
};

/** What finding the next instant the server's answer about an assessment changes reads. */
export type ResolveNextRefreshAtInput = {
  assessment: Pick<
    AssessmentSummary,
    "status" | "format" | "dueAt" | "startBy"
  >;
  /** The server's clock, so skew on the reader's machine never shifts the answer. */
  now: Date;
};

/** Every assessment on a list and the server's clock, to find when any of them next changes. */
export type ResolveEarliestRefreshAtInput = {
  assessments: ResolveNextRefreshAtInput["assessment"][];
  now: Date;
};

/** A timed assessment's deadline and the instant to judge its countdown at. */
export type ResolveCountdownStageInput = {
  dueAt: Date;
  now: Date;
};

/** What deciding whether an assessment reads as overdue reads. */
export type IsAssessmentOverdueInput = {
  format: AssessmentFormat;
  clock: AssessmentClockState;
};

/** What a list row's timed timing line reads. */
export type DescribeAssessmentListTimingInput = {
  assessment: Pick<
    AssessmentSummary,
    | "status"
    | "format"
    | "dueAt"
    | "milestones"
    | "collectionReason"
    | "displayTimeZone"
  >;
  /** Null before the reader's clock is known, which leaves out anything relative to now. */
  now: Date | null;
};

/** What a sender requests when setting an invitation's expiry and optional due date. */
export type ResolveInvitationDeadlinesInput = {
  requestedExpiresAt: Date;
  requestedDueAt: Date | null;
  timeZone: string;
  now: Date;
};

/** The two deadlines resolved for a new invitation, both rounded to the hour. */
export type InvitationDeadlines = {
  expiresAt: Date;
  dueAt: Date | null;
};

/** What accepting an assessment needs to resolve its due date. */
export type ResolveAcceptedDueAtInput = {
  pinnedDueAt: Date | null;
  acceptedAt: Date;
  deadlineDays: number;
  timeZone: string;
};

/** What accepting a timed assessment needs to resolve its start-by instant. */
export type ResolveStartByInput = {
  acceptedAt: Date;
  startWindowHours: number | null;
  invitationExpiresAt: Date | null;
  timeZone: string;
};

/** The brief's format and whether the sender pinned a due date, checked before issuing. */
export type AssertTimedBriefIssuableInput = {
  format: AssessmentFormat;
  hasDueAt: boolean;
};

/** Where an attempt runs and whether it records the screen, which together pick its disclosure. */
export type ResolveEnvironmentDisclosureVersionInput = {
  environment: AssessmentEnvironment;
  screenRecordingRequired: boolean;
};

/** A timed brief's working time and start window, to phrase for people. */
export type DescribeTimedFormatInput = {
  timeLimitMinutes: number;
  startWindowHours: number | null;
};

/** An invitation's expiry and the zone it was set in, as a view reads it. */
export type AssessmentInvitationView = {
  expiresAt: Date;
  timeZone: string;
};

/** The candidate's assessments, split by whether their lifecycle is over. */
export type CandidateAssessmentGroups = {
  open: AssessmentCandidateSummary[];
  closed: AssessmentCandidateSummary[];
};

/** A coding assessment's brief as the setup flow holds it before saving. */
export type AssessmentSetupBriefDraft = {
  body: string;
  stackTags: readonly string[];
  templateRepositoryFullName: string;
};

/** What a role assessment says to candidates, checked before it can go active. */
export type FindRoleAssessmentContentPublishBlockerInput = {
  kind: AssessmentKind;
  body: string;
  exercises: SimulationExercise[] | null;
  timeLimitMinutes: number | null;
  /** Null reads as General, which needs nothing beyond a brief. */
  codeTaskType: CodeTaskType | null;
  codeTaskReference: CodeTaskReference | null;
  templateRepositoryFullName: string | null;
};

/** What checking a grader reference against its assessment reads. */
export type AssertCodeTaskReferenceMatchesInput = {
  kind: AssessmentKind;
  codeTaskType: CodeTaskType | null;
  codeTaskReference: CodeTaskReference | null;
};

/** A canonical brief section's heading and the guidance shown while writing it. */
export type BriefSectionDefinition = {
  section: BriefSection;
  heading: string;
  placeholder: string;
  tip: string;
};

// Whitespace around the text is kept apart from it, so an edited section can be
// written back without disturbing the spacing the rest of the body was saved with.
/** One `##` block of a brief body, holding exactly the characters it was split from. */
export type BriefSectionBlock = {
  headingLine: string | null;
  heading: string | null;
  section: BriefSection | null;
  leading: string;
  text: string;
  trailing: string;
};

/** Where to put a canonical section the body does not have yet. */
export type InsertBriefSectionInput = {
  blocks: readonly BriefSectionBlock[];
  section: BriefSection;
};

/** What a brief's readiness checklist is judged from. */
export type AssessBriefReadinessInput = {
  title: string;
  body: string;
};

/** One advisory checklist item for a brief. */
export type BriefReadinessItem = {
  check: BriefReadinessCheck;
  label: string;
  isMet: boolean;
};

// Numbers stay as typed strings, the way the inputs hold them, so a cleared
// field reads as a change rather than as zero.
/** A role assessment's settings as the settings fields hold them before saving. */
export type RoleAssessmentSettingsDraft = {
  kind: AssessmentKind;
  /** Kept while a simulation is picked, like the environment; null reads as General. */
  codeTaskType: CodeTaskType | null;
  format: AssessmentFormat;
  expectedHours: string;
  deadlineDays: string;
  timeLimitMinutes: string;
  startWindowHours: string;
  /** Kept while a simulation is picked, so switching back to code restores it. */
  environment: AssessmentEnvironment;
  enabledEvals: readonly AssessmentEval[];
  aiKeyProviders: readonly AiKeyProvider[];
  aiBudgetUsd: string;
  followUpEnabled: boolean;
  followUpWindowHours: string;
  followUpQuestions: readonly FollowUpQuestionDraft[];
};

// `key` only keeps a row's React identity through reorders; it is never saved.
/** One follow-up question as the question list holds it before saving. */
export type FollowUpQuestionDraft = {
  key: string;
  prompt: string;
  suggestedMinutes: string;
};

// `key` only keeps a row's React identity through reorders; it is never saved.
/** One success criterion as the criteria list holds it before saving. */
export type SuccessCriterionDraft = {
  key: string;
  text: string;
  priority: SuccessCriterionPriority;
};

/** One weak existing criterion the model flagged, by its 0-based place in the list that was sent. */
export type SuccessCriterionLintFlag = {
  index: number;
  kind: SuccessCriterionLintKind;
  message: string;
  /** A replacement that passes the lint, or null when none was offered. */
  rewrite: string | null;
};

/** What a Suggest returns: new criteria to offer and flags on the existing ones. */
export type SuccessCriteriaSuggestions = {
  suggestions: RoleAssessmentSuccessCriterion[];
  flags: SuccessCriterionLintFlag[];
};

/** The one hint a criterion row shows under its text. */
export type CriterionLintHint = {
  kind: SuccessCriterionLintKind;
  message: string;
  rewrite: string | null;
};

// Held with the text the row had when sent: once the author edits the row, the
// flag describes text that is gone and stops showing.
/** A model flag as a criterion row keeps it between Suggests. */
export type StoredCriterionLintFlag = {
  flag: SuccessCriterionLintFlag;
  sentText: string;
};

/** A criterion row's current text and the model flag it was given, if any. */
export type PickCriterionLintHintInput = {
  text: string;
  modelFlag: StoredCriterionLintFlag | null;
};

/** The role, brief, company context and criteria a Suggest prompt is built from. */
export type SuccessCriteriaSuggestionPromptInput = {
  roleName: string;
  roleDescription: string | null;
  title: string;
  body: string;
  stackTags: readonly string[];
  contextHits: readonly CompanyContextHit[];
  criteria: readonly RoleAssessmentSuccessCriterion[];
  /** How many suggestions to ask for; 0 asks for flags only. */
  count: number;
  /** The draft's task type, resolved so a legacy null reads as General. */
  codeTaskType: CodeTaskType;
  /** The draft's grader reference, which no suggestion may give away. */
  codeTaskReference: CodeTaskReference | null;
};

/** The model's answer, checked against the criteria that were sent. */
export type ResolveSuccessCriteriaSuggestionsInput = {
  output: SuccessCriteriaSuggestionOutput;
  criteria: readonly RoleAssessmentSuccessCriterion[];
  count: number;
};

// The two are null together: an attempt with no follow-up pins neither.
/** A role assessment's follow-up as an attempt pins it at issue. */
export type PinnedFollowUp = {
  followUpQuestions: FollowUpQuestionSnapshot | null;
  followUpWindowHours: number | null;
};

// /////////////////////////////////////////////
/* Brief cohort insights types */
// /////////////////////////////////////////////

/** A role assessment's attempts, and the instant a lapsed invitation is judged at. */
export type BucketCohortFunnelInput = {
  assessments: readonly AssessmentSummary[];
  now: Date;
};

/** A brief's assessments counted by outcome and split into the list's segments. */
export type BriefCohortFunnel = {
  counts: Record<BriefFunnelOutcome, number>;
  segments: Record<BriefCohortSegment, AssessmentSummary[]>;
};

/** The fields of one collected assessment the time tile reads. */
export type CohortTimeRow = {
  format: AssessmentFormat;
  /** Null for a take-home. */
  timeLimitMinutes: number | null;
  collectionReason: AssessmentCollectionReason | null;
  acceptedAt: Date | null;
  startedAt: Date | null;
  submittedAt: Date;
};

/** How a cohort's collected timed assessments used their clock. */
export type TimedCohortTimeSummary = {
  collectedCount: number;
  timeUpCount: number;
  /** The limit every collected timed assessment shares, or null when versions set different ones. */
  sharedLimitMinutes: number | null;
  /** Median minutes used by those who finished early; null when limits differ or nobody did. */
  medianEarlyFinishMinutes: number | null;
  /** Median share of the limit used by those who finished early, 0–1; null when nobody did. */
  medianEarlyFinishShare: number | null;
};

/** How long a cohort's collected assessments took, by format. */
export type BriefCohortTimeSummary = {
  /** Null when no timed assessment was collected. */
  timed: TimedCohortTimeSummary | null;
  /** Median milliseconds from accept to submit over collected take-homes; null when none. */
  medianTurnaroundMs: number | null;
};

/** One brief version the cohort was issued at, and how many assessments pinned it. */
export type BriefVersionOption = {
  version: number;
  assessmentCount: number;
};

/** A brief's Insights search params, as the page received them. */
export type BriefInsightsRawSearchParams = {
  version: string | undefined;
  segment: string | undefined;
  sort: string | undefined;
};

/** A brief's Insights tab state, read from its search params. */
export type BriefInsightsUrlState = {
  /** Null for all versions. */
  version: number | null;
  /** Null for the default, which depends on what was collected. */
  segment: BriefCohortSegment | null;
  sort: BriefCohortSort;
};

/** Everything a role assessment's Insights tab reads, for one version or all of them. */
export type BriefCohortInsights = {
  roleAssessment: RoleAssessmentSummary;
  roleName: string;
  /** Every version the role assessment was issued at, oldest first, whatever version is in view. */
  versions: BriefVersionOption[];
  /** The version in view, or null for all versions. */
  version: number | null;
  outcomeCounts: Record<BriefFunnelOutcome, number>;
  time: BriefCohortTimeSummary;
  distributions: BriefEvalDistributions;
  /** The newest collected assessments, up to the table's row limit. */
  collectedRows: BriefCohortRow[];
  inProgress: AssessmentSummary[];
  didNotFinish: AssessmentSummary[];
};

/** What a page header needs to fold an assessment's status and lateness into one dot. */
export type DescribeAssessmentHeaderStatusInput = {
  status: AssessmentStatus;
  isOverdue: boolean;
  audience: DashboardAudience;
};

/** One labelled line of a role assessment's settings, as the details dialog lists them. */
export type AssessmentSettingRow = {
  label: string;
  value: string;
};
