import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNoPullRequestError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import {
  findAssessmentForCandidate,
  findAssessmentGithubContext,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubmitAssessmentInput = {
  userId: string;
  assessmentId: string;
  pullRequestNumber: number;
  database?: DbOrTransaction;
};

type ReadChosenPullRequestInput = {
  octokit: Awaited<ReturnType<typeof createInstallationOctokit>>;
  ownerLogin: string;
  repositoryName: string;
  pullRequestNumber: number;
};

type ChosenPullRequest = {
  state: string;
  mergedAt: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A 404 means the number does not exist on the repository, which for submission
// is the same as an unsubmittable pull request rather than an error to surface.
/** The chosen pull request's state, or null when GitHub has no such number. */
async function readChosenPullRequest({
  octokit,
  ownerLogin,
  repositoryName,
  pullRequestNumber,
}: ReadChosenPullRequestInput): Promise<ChosenPullRequest | null> {
  try {
    const { data } = await octokit.pulls.get({
      owner: ownerLogin,
      repo: repositoryName,
      pull_number: pullRequestNumber,
    });
    return { state: data.state, mergedAt: data.merged_at };
  } catch (error) {
    if (Reflect.get(error as object, "status") === 404) return null;
    throw toGithubRestError(error);
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The pull request is verified live rather than trusted from the client: the
// candidate could pass any number. It must be open or merged on the actual
// repository. The transition is a guarded update keyed on in_progress, so a
// race with a cancel or expiry cannot double-submit; freeze runs on success.
/** Submit a chosen pull request, closing the working window and freezing it. */
export async function submitAssessment({
  userId,
  assessmentId,
  pullRequestNumber,
  database = db,
}: SubmitAssessmentInput): Promise<void> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();
  if (found.status !== AssessmentStatus.InProgress) {
    throw new AssessmentInvalidTransitionError();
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

  const chosen = await readChosenPullRequest({
    octokit,
    ownerLogin,
    repositoryName,
    pullRequestNumber,
  });
  const isSubmittable =
    chosen !== null && (chosen.state === "open" || chosen.mergedAt !== null);
  if (!isSubmittable) throw new AssessmentNoPullRequestError();

  await transitionAssessment({
    assessmentId,
    to: AssessmentStatus.Submitted,
    expectedFrom: AssessmentStatus.InProgress,
    submissionPullRequestNumber: pullRequestNumber,
    database,
  });

  // Freeze and reconcile are independent: the repository stops accepting pushes
  // while the reconcile reads back whatever the deliveries missed. An instrumented
  // submission also scores its prompts, now that the conversation is complete.
  await inngest.send([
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
    ...(isInstrumentedEnvironment(toAssessmentEnvironment(found.environment))
      ? [
          {
            id: `workbench-prompts-score-${assessmentId}`,
            // Widened to string inside the spread without this; the event map is keyed by the literal.
            name: INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE as typeof INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
            data: { assessmentId },
          },
        ]
      : []),
  ]);
}
