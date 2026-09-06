import { ASSESSMENT_COLLABORATOR_WORKING_PERMISSION } from "@/lib/constants/assessments";
import type { AssessmentProvisioningContext } from "@/lib/types/assessments";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InviteCandidateCollaboratorActivityInput = {
  context: AssessmentProvisioningContext;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Idempotent by GitHub's own contract: re-inviting a pending or accepted
// collaborator at the same permission is a no-op, so a replay is safe.
/** Invite the candidate to their assessment repository with push access. */
export async function executeInviteCandidateCollaboratorActivity({
  context,
}: InviteCandidateCollaboratorActivityInput): Promise<void> {
  try {
    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [context.repositoryName],
    });

    await octokit.repos
      .addCollaborator({
        owner: context.accountLogin,
        repo: context.repositoryName,
        username: context.candidateLogin,
        permission: ASSESSMENT_COLLABORATOR_WORKING_PERMISSION,
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });
  } catch (error) {
    throw toInngestError(error);
  }
}
