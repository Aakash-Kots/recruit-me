import { ASSESSMENT_BRIEF_README_PATH } from "@/lib/constants/assessments";
import { buildBriefReadme } from "@/lib/helpers/assessments/build-brief-readme";
import type { AssessmentProvisioningContext } from "@/lib/types/assessments";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteBriefReadmeActivityInput = {
  context: AssessmentProvisioningContext;
  defaultBranch: string;
};

type WriteBriefReadmeResult = {
  /** The README commit, which is the baseline for a blank repository, or null. */
  commitSha: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Returns undefined, not null, to mean "no README yet" — distinct from a README
// present whose commit sha this read cannot cheaply recover.
/** Whether a README already exists on the branch, and its commit sha if known. */
async function readReadmeCommit(
  octokit: Awaited<ReturnType<typeof createInstallationOctokit>>,
  context: AssessmentProvisioningContext,
  defaultBranch: string,
): Promise<string | null | undefined> {
  try {
    await octokit.repos.getContent({
      owner: context.accountLogin,
      repo: context.repositoryName,
      path: ASSESSMENT_BRIEF_README_PATH,
      ref: defaultBranch,
    });
    return null;
  } catch (error) {
    if (Reflect.get(error as object, "status") === 404) return undefined;
    throw toGithubRestError(error);
  }
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Only for blank repositories: a templated one carries its own README and
// history. Idempotent on replay — a README already present is left as it is
// rather than rewritten, so the baseline commit does not move under the candidate.
/** Write the brief into a blank repository's README as its first commit. */
export async function executeWriteBriefReadmeActivity({
  context,
  defaultBranch,
}: WriteBriefReadmeActivityInput): Promise<WriteBriefReadmeResult> {
  try {
    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [context.repositoryName],
    });

    const existing = await readReadmeCommit(octokit, context, defaultBranch);
    if (existing !== undefined) return { commitSha: existing };

    const body = buildBriefReadme({
      briefTitle: context.briefTitle,
      briefBody: context.briefBody,
      successCriteria: context.successCriteria,
    });
    const { data } = await octokit.repos
      .createOrUpdateFileContents({
        owner: context.accountLogin,
        repo: context.repositoryName,
        path: ASSESSMENT_BRIEF_README_PATH,
        message: "Add assessment brief",
        content: Buffer.from(body, "utf8").toString("base64"),
        branch: defaultBranch,
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });

    return { commitSha: data.commit.sha ?? null };
  } catch (error) {
    throw toInngestError(error);
  }
}
