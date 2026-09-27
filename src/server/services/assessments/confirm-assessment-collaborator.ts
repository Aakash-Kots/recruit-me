import { AssessmentRepositoryStatus, AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import {
  findAssessmentForCandidate,
  findAssessmentGithubContext,
  isCandidateCollaborator,
} from "@/server/services/assessments/helpers";
import {
  markAssessmentRepositoryStatus,
  RepositoryKey,
} from "@/server/services/assessments/mark-assessment-repository-status";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConfirmAssessmentCollaboratorInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The `member` webhook normally records the accepted invite; this asks GitHub
// directly for when that delivery is lost or lands before the page loads.
/** Re-check GitHub for the candidate's accepted invite, recording it if so. */
export async function confirmAssessmentCollaborator({
  userId,
  assessmentId,
  database = db,
}: ConfirmAssessmentCollaboratorInput): Promise<boolean> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();
  if (toAssessmentStatus(found.status) !== AssessmentStatus.Ready) {
    throw new AssessmentInvalidTransitionError();
  }

  const context = await findAssessmentGithubContext({ assessmentId, database });
  if (!context) {
    throw new AssessmentProvisioningError(
      "The assessment repository is not ready yet",
    );
  }

  const { repositoryName } = splitRepositoryFullName(
    context.repository.fullName,
  );

  const octokit = await createInstallationOctokit({
    installationId: context.installationId,
    repositoryNames: [repositoryName],
  });

  const isCollaborator = await isCandidateCollaborator({
    octokit,
    repository: context.repository,
  });
  if (!isCollaborator) return false;

  await markAssessmentRepositoryStatus({
    by: RepositoryKey.AssessmentId,
    assessmentId,
    status: AssessmentRepositoryStatus.CollaboratorAccepted,
    database,
  });
  return true;
}
