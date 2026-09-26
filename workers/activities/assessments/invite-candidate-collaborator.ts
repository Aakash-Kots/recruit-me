import {
  ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION,
  ASSESSMENT_COLLABORATOR_WORKING_PERMISSION,
} from "@/lib/constants/assessments";
import { AssessmentFormat } from "@/lib/enums/assessments";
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

// Re-inviting at the same permission is a no-op on GitHub, so a replay is safe.
// A timed candidate is invited read-only; Start upgrades them to push.
/** Invite the candidate to their assessment repository at the access their format allows. */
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
        permission:
          context.format === AssessmentFormat.Timed
            ? ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION
            : ASSESSMENT_COLLABORATOR_WORKING_PERMISSION,
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });
  } catch (error) {
    throw toInngestError(error);
  }
}
