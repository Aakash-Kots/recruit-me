import { addMinutes } from "date-fns";
import { ASSESSMENT_COLLABORATOR_WORKING_PERMISSION } from "@/lib/constants/assessments";
import {
  INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
  INNGEST_EVENT_ASSESSMENT_STARTED,
} from "@/lib/constants/inngest-events";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import {
  AssessmentKind,
  AssessmentStartEligibility,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentCollaboratorPendingError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
  AssessmentStartWindowClosedError,
} from "@/lib/errors/assessments";
import { AssessmentRecordingNotLiveError } from "@/lib/errors/assessment-recordings";
import { resolveStartEligibility } from "@/lib/helpers/assessments/resolve-start-eligibility";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { StartedAssessment } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import type { Assessment } from "@/server/db/types";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findLiveRecording } from "@/server/services/assessment-recordings/helpers";
import {
  findAssessmentForCandidate,
  findAssessmentGithubContext,
  isCandidateCollaborator,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartAssessmentInput = {
  userId: string;
  assessmentId: string;
  /** When the candidate pressed Start; the window is judged here, not after GitHub. */
  requestedAt: Date;
  database?: DbOrTransaction;
};

/** What starting one attempt reads, whatever its kind. */
type StartAttemptInput = {
  userId: string;
  assessmentId: string;
  found: Assessment;
  requestedAt: Date;
  database: DbOrTransaction;
};

type ClockStartInput = {
  userId: string;
  assessmentId: string;
  timeLimitMinutes: number;
  /** Whether Start granted push access, which a lost race must take back. */
  grantedPushAccess: boolean;
  database: DbOrTransaction;
};

type SettleLostStartInput = {
  userId: string;
  assessmentId: string;
  grantedPushAccess: boolean;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only a timed row that has started carries both stamps, so a take-home in
// progress never reads as an already-pressed Start.
/** The clock an already-started timed row runs on, or null when it has none. */
function readStartedClock(row: Assessment): StartedAssessment | null {
  if (
    toAssessmentStatus(row.status) !== AssessmentStatus.InProgress ||
    row.startedAt === null ||
    row.dueAt === null
  ) {
    return null;
  }
  return { startedAt: row.startedAt, dueAt: row.dueAt };
}

// When push was already granted, any loss but a concurrent Start takes it back,
// via the downgrade rather than the freeze, which skips while another freeze sleeps.
/** Resolve a Start whose transition lost, from wherever the row now is. */
async function settleLostStart({
  userId,
  assessmentId,
  grantedPushAccess,
  database,
}: SettleLostStartInput): Promise<StartedAssessment> {
  const current = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!current) throw new AssessmentNotFoundError();

  const started = readStartedClock(current);
  if (started) return started;

  if (grantedPushAccess) {
    await inngest.send({
      id: `assessment-downgrade-${assessmentId}-start-rollback`,
      name: INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
      data: { assessmentId },
    });
  }

  if (toAssessmentStatus(current.status) === AssessmentStatus.Expired) {
    throw new AssessmentStartWindowClosedError();
  }
  throw new AssessmentInvalidTransitionError();
}

// The clock is stamped only now, after whatever access Start had to grant, so
// that work never eats the candidate's time.
/** Move a ready attempt to in progress with its due date, and start its deadline job. */
async function startClock({
  userId,
  assessmentId,
  timeLimitMinutes,
  grantedPushAccess,
  database,
}: ClockStartInput): Promise<StartedAssessment> {
  const startedAt = new Date();
  const dueAt = addMinutes(startedAt, timeLimitMinutes);

  try {
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.InProgress,
      expectedFrom: AssessmentStatus.Ready,
      dueAt,
      milestoneAt: startedAt,
      database,
    });
  } catch (error) {
    if (!(error instanceof AssessmentInvalidTransitionError)) throw error;
    return settleLostStart({ userId, assessmentId, grantedPushAccess, database });
  }

  await inngest.send({
    id: `assessment-started-${assessmentId}`,
    name: INNGEST_EVENT_ASSESSMENT_STARTED,
    data: { assessmentId, dueAt: dueAt.toISOString() },
  });

  return { startedAt, dueAt };
}

// Nothing is locked across the GitHub calls: the guarded transition decides a race.
/** Start a timed coding task, upgrading the candidate to push first. */
async function startCodeAttempt({
  userId,
  assessmentId,
  found,
  requestedAt,
  database,
}: StartAttemptInput): Promise<StartedAssessment> {
  const context = await findAssessmentGithubContext({ assessmentId, database });
  if (!context) {
    throw new AssessmentProvisioningError(
      "The assessment repository is not ready yet",
    );
  }

  const liveRecording = found.screenRecordingRequired
    ? await findLiveRecording({
        assessmentId,
        kind: AssessmentRecordingKind.WorkSession,
        database,
      })
    : null;

  const eligibility = resolveStartEligibility({
    kind: AssessmentKind.Code,
    status: toAssessmentStatus(found.status),
    startBy: found.startBy,
    repositoryStatus: toAssessmentRepositoryStatus(context.repository.status),
    isRecordingRequired: found.screenRecordingRequired,
    isRecordingLive: liveRecording !== null,
    now: requestedAt,
  });

  switch (eligibility) {
    case AssessmentStartEligibility.NotReady: {
      const started = readStartedClock(found);
      if (started) return started;
      throw new AssessmentInvalidTransitionError();
    }
    case AssessmentStartEligibility.StartWindowClosed:
      throw new AssessmentStartWindowClosedError();
    case AssessmentStartEligibility.AwaitingGithubInvite:
      throw new AssessmentCollaboratorPendingError();
    case AssessmentStartEligibility.RecordingNotLive:
      throw new AssessmentRecordingNotLiveError();
    case AssessmentStartEligibility.Eligible:
      break;
  }

  if (found.timeLimitMinutes === null) {
    throw new AssessmentInvalidTransitionError();
  }
  const { timeLimitMinutes } = found;

  const { ownerLogin, repositoryName } = splitRepositoryFullName(
    context.repository.fullName,
  );

  const octokit = await createInstallationOctokit({
    installationId: context.installationId,
    repositoryNames: [repositoryName],
  });

  // Checked before the upgrade: on a non-collaborator the same call would send a
  // fresh push invitation, a way to push without starting the clock.
  const isCollaborator = await isCandidateCollaborator({
    octokit,
    repository: context.repository,
  });
  if (!isCollaborator) throw new AssessmentCollaboratorPendingError();

  await octokit.repos
    .addCollaborator({
      owner: ownerLogin,
      repo: repositoryName,
      username: context.repository.candidateGithubLogin,
      permission: ASSESSMENT_COLLABORATOR_WORKING_PERMISSION,
    })
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });

  return startClock({
    userId,
    assessmentId,
    timeLimitMinutes,
    grantedPushAccess: true,
    database,
  });
}

// There is no repository to reach, so the status, the start window and a live
// take gate Start. The audio checks are the browser's; nothing here waits on them.
/** Start a job simulation's clock. */
async function startSimulationAttempt({
  userId,
  assessmentId,
  found,
  requestedAt,
  database,
}: StartAttemptInput): Promise<StartedAssessment> {
  const liveRecording = found.screenRecordingRequired
    ? await findLiveRecording({
        assessmentId,
        kind: AssessmentRecordingKind.WorkSession,
        database,
      })
    : null;

  const eligibility = resolveStartEligibility({
    kind: AssessmentKind.Simulation,
    status: toAssessmentStatus(found.status),
    startBy: found.startBy,
    repositoryStatus: null,
    isRecordingRequired: found.screenRecordingRequired,
    isRecordingLive: liveRecording !== null,
    now: requestedAt,
  });

  if (eligibility === AssessmentStartEligibility.NotReady) {
    const started = readStartedClock(found);
    if (started) return started;
    throw new AssessmentInvalidTransitionError();
  }
  if (eligibility === AssessmentStartEligibility.StartWindowClosed) {
    throw new AssessmentStartWindowClosedError();
  }
  if (eligibility === AssessmentStartEligibility.RecordingNotLive) {
    throw new AssessmentRecordingNotLiveError();
  }
  if (found.timeLimitMinutes === null) {
    throw new AssessmentInvalidTransitionError();
  }

  return startClock({
    userId,
    assessmentId,
    timeLimitMinutes: found.timeLimitMinutes,
    grantedPushAccess: false,
    database,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Start a timed assessment's clock by its kind's path. */
export async function startAssessment({
  userId,
  assessmentId,
  requestedAt,
  database = db,
}: StartAssessmentInput): Promise<StartedAssessment> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();

  const attempt: StartAttemptInput = {
    userId,
    assessmentId,
    found,
    requestedAt,
    database,
  };
  const kindFields = toAssessmentKindFields(found);
  switch (kindFields.kind) {
    case AssessmentKind.Code:
      return startCodeAttempt(attempt);
    case AssessmentKind.Simulation:
      return startSimulationAttempt(attempt);
    default: {
      const unhandled: never = kindFields;
      throw new Error(`Unhandled assessment kind: ${JSON.stringify(unhandled)}`);
    }
  }
}
