import { addMilliseconds } from "date-fns";
import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import {
  type AssessmentCollectionReason,
  type AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { SubmittedAssessment } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import type { AssessmentFollowUp } from "@/server/db/types";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { openFollowUp } from "@/server/services/assessment-follow-ups/open-follow-up";
import {
  findAssessmentById,
  findAssessmentGithubContext,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectAssessmentInput = {
  assessmentId: string;
  reason: AssessmentCollectionReason;
  database?: DbOrTransaction;
};

type BuildCollectionEventsInput = {
  assessmentId: string;
  submissionHeadSha: string;
  environment: AssessmentEnvironment;
  /** The follow-up the submission opened, or null when the attempt has none. */
  followUp: AssessmentFollowUp | null;
  screenRecordingRequired: boolean;
  submittedAt: Date;
};

type CollectionEvents = Parameters<typeof inngest.send>[0];

type SettleLostCollectionInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A row in either is already collected: whoever got there first recorded its head.
const COLLECTED_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Submitted,
  AssessmentStatus.Completed,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Freeze and reconcile are independent: the repository stops accepting pushes
// while the reconcile reads back whatever the deliveries missed. The evals judge
// the submitted head. An instrumented submission also scores its prompts, now
// that the conversation is complete, a pinned follow-up starts its window, and a
// recording is finalized once its upload grace runs out. Every id is
// deterministic, so a re-send is dropped by Inngest's deduplication.
/** The follow-up events every collected submission sends. */
function buildCollectionEvents({
  assessmentId,
  submissionHeadSha,
  environment,
  followUp,
  screenRecordingRequired,
  submittedAt,
}: BuildCollectionEventsInput): CollectionEvents {
  return [
    {
      id: `assessment-freeze-${assessmentId}`,
      name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      data: { assessmentId },
    },
    {
      id: `assessment-reconcile-${assessmentId}-submit`,
      name: INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
      data: { assessmentId },
    },
    {
      id: `evals-${assessmentId}-${submissionHeadSha}`,
      name: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
      data: { assessmentId, headSha: submissionHeadSha },
    },
    ...(isInstrumentedEnvironment(environment)
      ? [
          {
            id: `workbench-prompts-score-${assessmentId}`,
            // Widened to string inside the spread without this; the event map is keyed by the literal.
            name: INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE as typeof INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
            data: { assessmentId },
          },
        ]
      : []),
    ...(followUp
      ? [
          {
            id: `assessment-follow-up-opened-${assessmentId}`,
            name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED as typeof INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
            data: {
              assessmentId,
              openedAt: followUp.createdAt.toISOString(),
              dueAt: followUp.dueAt.toISOString(),
            },
          },
        ]
      : []),
    ...(screenRecordingRequired
      ? [
          {
            id: `assessment-recording-finalize-${assessmentId}`,
            name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE as typeof INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
            data: {
              assessmentId,
              finalizeAt: addMilliseconds(
                submittedAt,
                ASSESSMENT_RECORDING_UPLOAD_GRACE_MS,
              ).toISOString(),
            },
          },
        ]
      : []),
  ];
}

// The re-send covers a winner whose own send never landed, such as a deadline
// job retrying after its update committed.
/** Resolve a collect that found the row already moved, from wherever it now is. */
async function settleLostCollection({
  assessmentId,
  database,
}: SettleLostCollectionInput): Promise<SubmittedAssessment> {
  const current = await findAssessmentById({ assessmentId, database });
  if (!current) throw new AssessmentNotFoundError();
  if (
    !COLLECTED_STATUSES.includes(toAssessmentStatus(current.status)) ||
    current.submittedAt === null ||
    current.submissionHeadSha === null
  ) {
    throw new AssessmentInvalidTransitionError();
  }

  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  await inngest.send(
    buildCollectionEvents({
      assessmentId,
      submissionHeadSha: current.submissionHeadSha,
      environment: toAssessmentEnvironment(current.environment),
      followUp,
      screenRecordingRequired: current.screenRecordingRequired,
      submittedAt: current.submittedAt,
    }),
  );

  return {
    submittedAt: current.submittedAt,
    submissionHeadSha: current.submissionHeadSha,
    collectionReason: toAssessmentCollectionReason(current.collectionReason),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Not scoped to a user: the candidate's submit and the deadline job each
// authorise before calling. The head is read from GitHub before the transition,
// never trusted from a client, so a failed read leaves the row in progress to
// retry; the guarded transition decides a race between the two callers, and the
// follow-up opens in the same transaction so a submission never lacks one.
/** Collect an in-progress assessment: record its head, move it to submitted, and send the follow-ups. */
export async function collectAssessment({
  assessmentId,
  reason,
  database = db,
}: CollectAssessmentInput): Promise<SubmittedAssessment> {
  const found = await findAssessmentById({ assessmentId, database });
  if (!found) throw new AssessmentNotFoundError();
  if (toAssessmentStatus(found.status) !== AssessmentStatus.InProgress) {
    return settleLostCollection({ assessmentId, database });
  }

  const context = await findAssessmentGithubContext({ assessmentId, database });
  if (!context) {
    throw new AssessmentProvisioningError(
      "The assessment repository is not ready yet",
    );
  }

  const { ownerLogin, repositoryName } = splitRepositoryFullName(
    context.repository.fullName,
  );

  const octokit = await createInstallationOctokit({
    installationId: context.installationId,
    repositoryNames: [repositoryName],
  });

  const submissionHeadSha = await octokit.repos
    .getBranch({
      owner: ownerLogin,
      repo: repositoryName,
      branch: context.repository.defaultBranch,
    })
    .then(({ data }) => data.commit.sha)
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });

  const submittedAt = new Date();
  let followUp: AssessmentFollowUp | null;
  try {
    followUp = await database.transaction(async (transaction) => {
      await transitionAssessment({
        assessmentId,
        to: AssessmentStatus.Submitted,
        expectedFrom: AssessmentStatus.InProgress,
        submissionHeadSha,
        collectionReason: reason,
        milestoneAt: submittedAt,
        database: transaction,
      });
      return openFollowUp({
        assessmentId,
        pinned: found,
        openedAt: submittedAt,
        database: transaction,
      });
    });
  } catch (error) {
    if (!(error instanceof AssessmentInvalidTransitionError)) throw error;
    return settleLostCollection({ assessmentId, database });
  }

  await inngest.send(
    buildCollectionEvents({
      assessmentId,
      submissionHeadSha,
      environment: toAssessmentEnvironment(found.environment),
      followUp,
      screenRecordingRequired: found.screenRecordingRequired,
      submittedAt,
    }),
  );

  return { submittedAt, submissionHeadSha, collectionReason: reason };
}
