import {
  addDays,
  addHours,
  addMilliseconds,
  addMinutes,
  subHours,
  subMinutes,
} from "date-fns";
import {
  TIMED_ASSESSMENT_DEMO_AI_KEY_API_ORIGIN,
  TIMED_ASSESSMENT_DEMO_AI_KEY_BUDGET_USD,
  TIMED_ASSESSMENT_DEMO_AI_KEY_PROVIDERS,
  TIMED_ASSESSMENT_DEMO_AI_KEY_SPENT_USD,
  TIMED_ASSESSMENT_DEMO_AI_KEY_TOKEN,
  TIMED_ASSESSMENT_DEMO_BRIEF_BODY,
  TIMED_ASSESSMENT_DEMO_BRIEF_TITLE,
  TIMED_ASSESSMENT_DEMO_CAPTURE_SETTINGS_SHA,
  TIMED_ASSESSMENT_DEMO_DEFAULT_BRANCH,
  TIMED_ASSESSMENT_DEMO_FOLLOW_UP_MINUTES,
  TIMED_ASSESSMENT_DEMO_FOLLOW_UP_QUESTION_COUNT,
  TIMED_ASSESSMENT_DEMO_FOLLOW_UP_WINDOW_HOURS,
  TIMED_ASSESSMENT_DEMO_HARNESS_EVENT_COUNT,
  TIMED_ASSESSMENT_DEMO_ID,
  TIMED_ASSESSMENT_DEMO_METRICS,
  TIMED_ASSESSMENT_DEMO_REPOSITORY_FULL_NAME,
  TIMED_ASSESSMENT_DEMO_START_WINDOW_HOURS,
  TIMED_ASSESSMENT_DEMO_SUBMISSION_SHA,
  TIMED_ASSESSMENT_DEMO_TIME_LEFT_MS,
  TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
  TIMED_ASSESSMENT_DEMO_TIME_ZONE,
  TIMED_ASSESSMENT_DEMO_WORKSPACE_NAME,
} from "@/lib/constants/timed-assessment-demo";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentCollectionReason,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentRepositoryStatus,
  AssessmentStartEligibility,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { TimedAssessmentDemoStage } from "@/lib/enums/timed-assessment-demo";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { resolveFollowUpDisclosure } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-disclosure";
import { resolveRecordingConsent } from "@/lib/helpers/assessment-recordings/resolve-recording-consent";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentDashboard,
  AssessmentRepositoryView,
} from "@/lib/types/assessments";
import type {
  BuildTimedAssessmentDemoFixtureInput,
  TimedAssessmentDemoFixture,
} from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DemoClock = {
  startBy: Date | null;
  startedAt: Date | null;
  dueAt: Date | null;
  submittedAt: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STAGE_STATUSES: Record<TimedAssessmentDemoStage, AssessmentStatus> = {
  [TimedAssessmentDemoStage.Invited]: AssessmentStatus.Invited,
  [TimedAssessmentDemoStage.InvitedWithoutGithub]: AssessmentStatus.Invited,
  [TimedAssessmentDemoStage.SettingUpRepository]: AssessmentStatus.Accepted,
  [TimedAssessmentDemoStage.ProvisioningFailed]: AssessmentStatus.Accepted,
  [TimedAssessmentDemoStage.AwaitingGithubInvite]: AssessmentStatus.Ready,
  [TimedAssessmentDemoStage.Ready]: AssessmentStatus.Ready,
  [TimedAssessmentDemoStage.StartWindowClosed]: AssessmentStatus.Ready,
  [TimedAssessmentDemoStage.InProgress]: AssessmentStatus.InProgress,
  [TimedAssessmentDemoStage.Submitted]: AssessmentStatus.Submitted,
  [TimedAssessmentDemoStage.TimeExpired]: AssessmentStatus.Submitted,
  [TimedAssessmentDemoStage.Declined]: AssessmentStatus.Declined,
};

// Null until provisioning has created the repository.
const STAGE_REPOSITORY_STATUSES: Record<
  TimedAssessmentDemoStage,
  AssessmentRepositoryStatus | null
> = {
  [TimedAssessmentDemoStage.Invited]: null,
  [TimedAssessmentDemoStage.InvitedWithoutGithub]: null,
  [TimedAssessmentDemoStage.SettingUpRepository]: null,
  [TimedAssessmentDemoStage.ProvisioningFailed]: null,
  [TimedAssessmentDemoStage.AwaitingGithubInvite]:
    AssessmentRepositoryStatus.Provisioned,
  [TimedAssessmentDemoStage.Ready]:
    AssessmentRepositoryStatus.CollaboratorAccepted,
  [TimedAssessmentDemoStage.StartWindowClosed]:
    AssessmentRepositoryStatus.CollaboratorAccepted,
  [TimedAssessmentDemoStage.InProgress]:
    AssessmentRepositoryStatus.CollaboratorAccepted,
  [TimedAssessmentDemoStage.Submitted]: AssessmentRepositoryStatus.Frozen,
  [TimedAssessmentDemoStage.TimeExpired]: AssessmentRepositoryStatus.Frozen,
  [TimedAssessmentDemoStage.Declined]: null,
};

const STAGE_COLLECTION_REASONS: Partial<
  Record<TimedAssessmentDemoStage, AssessmentCollectionReason>
> = {
  [TimedAssessmentDemoStage.Submitted]: AssessmentCollectionReason.Submitted,
  [TimedAssessmentDemoStage.TimeExpired]:
    AssessmentCollectionReason.TimeExpired,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every instant hangs off `now`, so a reload always lands on the same moment of
// the stage: a fresh start window, or the chosen time left on the clock.
function buildDemoClock({
  scenario,
  now,
}: BuildTimedAssessmentDemoFixtureInput): DemoClock {
  const acceptedStartBy = addHours(
    subHours(now, 1),
    TIMED_ASSESSMENT_DEMO_START_WINDOW_HOURS,
  );
  switch (scenario.stage) {
    case TimedAssessmentDemoStage.Invited:
    case TimedAssessmentDemoStage.InvitedWithoutGithub:
    case TimedAssessmentDemoStage.Declined:
      return { startBy: null, startedAt: null, dueAt: null, submittedAt: null };
    case TimedAssessmentDemoStage.SettingUpRepository:
    case TimedAssessmentDemoStage.ProvisioningFailed:
    case TimedAssessmentDemoStage.AwaitingGithubInvite:
    case TimedAssessmentDemoStage.Ready:
      return {
        startBy: acceptedStartBy,
        startedAt: null,
        dueAt: null,
        submittedAt: null,
      };
    case TimedAssessmentDemoStage.StartWindowClosed:
      return {
        startBy: subHours(now, 2),
        startedAt: null,
        dueAt: null,
        submittedAt: null,
      };
    case TimedAssessmentDemoStage.InProgress: {
      const dueAt = addMilliseconds(
        now,
        TIMED_ASSESSMENT_DEMO_TIME_LEFT_MS[scenario.timeLeft],
      );
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(dueAt, TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES),
        dueAt,
        submittedAt: null,
      };
    }
    case TimedAssessmentDemoStage.Submitted: {
      const dueAt = addMinutes(now, 23);
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(dueAt, TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES),
        dueAt,
        submittedAt: subMinutes(now, 1),
      };
    }
    case TimedAssessmentDemoStage.TimeExpired: {
      const dueAt = subMinutes(now, 1);
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(dueAt, TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES),
        dueAt,
        submittedAt: dueAt,
      };
    }
  }
}

function resolveDemoStartEligibility({
  scenario,
}: BuildTimedAssessmentDemoFixtureInput): AssessmentStartEligibility {
  switch (scenario.stage) {
    case TimedAssessmentDemoStage.AwaitingGithubInvite:
      return AssessmentStartEligibility.AwaitingGithubInvite;
    case TimedAssessmentDemoStage.StartWindowClosed:
      return AssessmentStartEligibility.StartWindowClosed;
    case TimedAssessmentDemoStage.Ready:
      return scenario.isRecorded
        ? AssessmentStartEligibility.RecordingNotLive
        : AssessmentStartEligibility.Eligible;
    default:
      return AssessmentStartEligibility.NotReady;
  }
}

// Only a collected attempt with a follow-up pinned has opened one.
function buildDemoFollowUp({
  scenario,
  now,
}: BuildTimedAssessmentDemoFixtureInput): AssessmentFollowUpSummary | null {
  const isCollected = STAGE_COLLECTION_REASONS[scenario.stage] !== undefined;
  if (!scenario.hasFollowUp || !isCollected) return null;
  const dueAt = addHours(now, TIMED_ASSESSMENT_DEMO_FOLLOW_UP_WINDOW_HOURS);
  return {
    status: AssessmentFollowUpStatus.Pending,
    dueAt,
    expiresAt: addHours(dueAt, 1),
    consentedAt: null,
    startedAt: null,
    completedAt: null,
    questionCount: TIMED_ASSESSMENT_DEMO_FOLLOW_UP_QUESTION_COUNT,
    totalSuggestedMinutes: TIMED_ASSESSMENT_DEMO_FOLLOW_UP_MINUTES,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Everything the candidate assessment screen reads, hardcoded for one dev demo scenario. */
export function buildTimedAssessmentDemoFixture(
  input: BuildTimedAssessmentDemoFixtureInput,
): TimedAssessmentDemoFixture {
  const { scenario, now } = input;
  const status = STAGE_STATUSES[scenario.stage];
  const clock = buildDemoClock(input);
  const repositoryStatus = STAGE_REPOSITORY_STATUSES[scenario.stage];
  const repository: AssessmentRepositoryView | null =
    repositoryStatus === null
      ? null
      : {
          fullName: TIMED_ASSESSMENT_DEMO_REPOSITORY_FULL_NAME,
          htmlUrl: `https://github.com/${TIMED_ASSESSMENT_DEMO_REPOSITORY_FULL_NAME}`,
          defaultBranch: TIMED_ASSESSMENT_DEMO_DEFAULT_BRANCH,
          status: repositoryStatus,
        };
  const collectionReason = STAGE_COLLECTION_REASONS[scenario.stage] ?? null;
  const disclosureVersion = resolveEnvironmentDisclosureVersion({
    environment: scenario.environment,
    screenRecordingRequired: scenario.isRecorded,
  });
  const aiKeyProviders = scenario.hasAiKey
    ? [...TIMED_ASSESSMENT_DEMO_AI_KEY_PROVIDERS]
    : [];
  const isInProgress = status === AssessmentStatus.InProgress;

  const dashboard: AssessmentDashboard | null = !isInProgress
    ? null
    : disclosureVersion === AssessmentDisclosureVersion.V1
      ? {
          disclosureVersion,
          hasActivity: true,
          metrics: TIMED_ASSESSMENT_DEMO_METRICS,
        }
      : {
          disclosureVersion,
          hasActivity: true,
          metrics: TIMED_ASSESSMENT_DEMO_METRICS,
          workbench: { kind: WorkbenchDisclosureKind.PendingSubmission },
        };

  return {
    detail: {
      id: TIMED_ASSESSMENT_DEMO_ID,
      kind: AssessmentKind.Code,
      status,
      workspaceName: TIMED_ASSESSMENT_DEMO_WORKSPACE_NAME,
      briefTitle: TIMED_ASSESSMENT_DEMO_BRIEF_TITLE,
      briefBody: TIMED_ASSESSMENT_DEMO_BRIEF_BODY,
      expectedHours: TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES / 60,
      deadlineDays: TIMED_ASSESSMENT_DEMO_START_WINDOW_HOURS / 24,
      dueAt: clock.dueAt,
      isOverdue: false,
      invitationExpiresAt: addDays(now, 6),
      displayTimeZone: TIMED_ASSESSMENT_DEMO_TIME_ZONE,
      environment: scenario.environment,
      format: AssessmentFormat.Timed,
      timeLimitMinutes: TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
      startWindowHours: TIMED_ASSESSMENT_DEMO_START_WINDOW_HOURS,
      startBy: clock.startBy,
      startedAt: clock.startedAt,
      isScreenRecorded: scenario.isRecorded,
      submittedAt: clock.submittedAt,
      collectionReason,
      startEligibility: resolveDemoStartEligibility(input),
      disclosure: resolveVisibilityDisclosure(disclosureVersion),
      recordingConsent: scenario.isRecorded
        ? resolveRecordingConsent(null)
        : null,
      successCriteria: [],
      hasLinkedGithub:
        scenario.stage !== TimedAssessmentDemoStage.InvitedWithoutGithub,
      hasProvisioningFailed:
        scenario.stage === TimedAssessmentDemoStage.ProvisioningFailed,
      submissionHeadSha:
        collectionReason === null ? null : TIMED_ASSESSMENT_DEMO_SUBMISSION_SHA,
      repository,
      pinnedFollowUp: scenario.hasFollowUp
        ? {
            questionCount: TIMED_ASSESSMENT_DEMO_FOLLOW_UP_QUESTION_COUNT,
            totalSuggestedMinutes: TIMED_ASSESSMENT_DEMO_FOLLOW_UP_MINUTES,
            windowHours: TIMED_ASSESSMENT_DEMO_FOLLOW_UP_WINDOW_HOURS,
          }
        : null,
      followUpDisclosure: scenario.hasFollowUp
        ? resolveFollowUpDisclosure(null)
        : null,
      followUp: buildDemoFollowUp(input),
      aiKeyProviders,
      aiKey:
        isInProgress && scenario.hasAiKey && clock.dueAt !== null
          ? {
              token: TIMED_ASSESSMENT_DEMO_AI_KEY_TOKEN,
              apiOrigin: TIMED_ASSESSMENT_DEMO_AI_KEY_API_ORIGIN,
              providers: aiKeyProviders,
              expiresAt: clock.dueAt,
              budgetUsd: TIMED_ASSESSMENT_DEMO_AI_KEY_BUDGET_USD,
              spentUsd: TIMED_ASSESSMENT_DEMO_AI_KEY_SPENT_USD,
            }
          : null,
    },
    dashboard,
    harnessActivity:
      isInProgress &&
      scenario.environment === AssessmentEnvironment.OwnHarness &&
      clock.startedAt !== null
        ? {
            eventCount: TIMED_ASSESSMENT_DEMO_HARNESS_EVENT_COUNT,
            firstActivityAt: addMinutes(clock.startedAt, 4),
            captureSettingsSha: TIMED_ASSESSMENT_DEMO_CAPTURE_SETTINGS_SHA,
            captureConfigChange: null,
          }
        : null,
  };
}
