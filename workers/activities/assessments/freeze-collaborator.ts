import { ASSESSMENT_COLLABORATOR_FROZEN_PERMISSION } from "@/lib/constants/assessments";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import { db } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findAssessmentGithubContext } from "@/server/services/assessments/helpers";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FreezeCollaboratorActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A no-op when the assessment never got a repository — a cancel before
// provisioning finished has nothing to downgrade. Re-inviting an existing
// collaborator at `pull` is idempotent by GitHub's contract, so a replay is safe.
/** Downgrade the candidate to read-only, keeping their access to fork but not push. */
export async function executeFreezeCollaboratorActivity({
  assessmentId,
}: FreezeCollaboratorActivityInput): Promise<void> {
  try {
    const context = await findAssessmentGithubContext({
      assessmentId,
      database: db,
    });
    if (context === null) return;

    const { ownerLogin, repositoryName } = splitRepositoryFullName(
      context.repository.fullName,
    );

    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [repositoryName],
    });

    await octokit.repos
      .addCollaborator({
        owner: ownerLogin,
        repo: repositoryName,
        username: context.repository.candidateGithubLogin,
        permission: ASSESSMENT_COLLABORATOR_FROZEN_PERMISSION,
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });
  } catch (error) {
    throw toInngestError(error);
  }
}
