import { addMinutes } from "date-fns";
import { ASSESSMENT_COLLABORATOR_WORKING_PERMISSION } from "@/lib/constants/assessments";
import {
  INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
  INNGEST_EVENT_ASSESSMENT_STARTED,
} from "@/lib/constants/inngest-events";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import {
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

type SettleLostStartInput = {
  userId: string;
  assessmentId: string;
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

// Push was already granted, so any loss but a concurrent Start takes it back, via
// the downgrade rather than the freeze, which skips while another freeze sleeps.
/** Resolve a Start whose transition lost, from wherever the row now is. */
async function settleLostStart({
  userId,
  assessmentId,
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

  await inngest.send({
    id: `assessment-downgrade-${assessmentId}-start-rollback`,
    name: INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
    data: { assessmentId },
  });

  if (toAssessmentStatus(current.status) === AssessmentStatus.Expired) {
    throw new AssessmentStartWindowClosedError();
  }
  throw new AssessmentInvalidTransitionError();
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Nothing is locked across the GitHub calls: the guarded transition decides a
// race, and the clock is stamped after the upgrade so GitHub never eats the time.
/** Start a timed assessment's clock, upgrading the candidate to push first. */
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

  const startedAt = new Date();
  const dueAt = addMinutes(startedAt, found.timeLimitMinutes);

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
    return settleLostStart({ userId, assessmentId, database });
  }

  await inngest.send({
    id: `assessment-started-${assessmentId}`,
    name: INNGEST_EVENT_ASSESSMENT_STARTED,
    data: { assessmentId, dueAt: dueAt.toISOString() },
  });

  return { startedAt, dueAt };
}
