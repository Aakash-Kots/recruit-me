import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { SubmittedAssessment } from "@/lib/types/assessments";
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
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The head is read from GitHub before the transition, never trusted from the
// client, so a failed read leaves the assessment in progress to retry.
/** Submit the assessment as done, recording its final commit and freezing it. */
export async function submitAssessment({
  userId,
  assessmentId,
  database = db,
}: SubmitAssessmentInput): Promise<SubmittedAssessment> {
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
  await transitionAssessment({
    assessmentId,
    to: AssessmentStatus.Submitted,
    expectedFrom: AssessmentStatus.InProgress,
    submissionHeadSha,
    milestoneAt: submittedAt,
    database,
  });

  // Freeze and reconcile are independent: the repository stops accepting pushes
  // while the reconcile reads back whatever the deliveries missed. The evals judge
  // the submitted head. An instrumented submission also scores its prompts, now
  // that the conversation is complete.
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
    {
      id: `evals-${assessmentId}-${submissionHeadSha}`,
      name: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
      data: { assessmentId, headSha: submissionHeadSha },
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

  return { submittedAt, submissionHeadSha };
}
