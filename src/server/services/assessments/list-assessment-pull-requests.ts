import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  AssessmentProvisioningError,
} from "@/lib/errors/assessments";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { AssessmentPullRequestOption } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import {
  findAssessmentForCandidate,
  findAssessmentGithubContext,
} from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAssessmentPullRequestsInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reads live from GitHub rather than a stored list: the candidate opens pull
// requests after provisioning, so the submission picker has to reflect the
// repository as it is now. Only open or merged pull requests are submittable.
/** The open or merged pull requests a candidate can submit, newest first. */
export async function listAssessmentPullRequests({
  userId,
  assessmentId,
  database = dbRead,
}: ListAssessmentPullRequestsInput): Promise<AssessmentPullRequestOption[]> {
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

  const pulls = await octokit.pulls
    .list({
      owner: ownerLogin,
      repo: repositoryName,
      state: "all",
      sort: "updated",
      direction: "desc",
      per_page: 100,
    })
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });

  return pulls.data
    .filter((pull) => pull.state === "open" || pull.merged_at !== null)
    .map((pull) => ({
      number: pull.number,
      title: pull.title,
      isMerged: pull.merged_at !== null,
      updatedAt: new Date(pull.updated_at),
    }));
}
