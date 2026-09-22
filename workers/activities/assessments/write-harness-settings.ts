import {
  HARNESS_COMMITTED_SETTINGS_MARKER,
  HARNESS_COMMITTED_SETTINGS_PATH,
  HARNESS_PUSH_TOKEN_TTL_MS,
  HARNESS_REPO_TOKEN_GRACE_MS,
} from "@/lib/constants/harness";
import { AssessmentProvisioningError } from "@/lib/errors/assessments";
import { mergeHarnessSettings } from "@/lib/helpers/harness/merge-harness-settings";
import { renderCommittedClaudeSettings } from "@/lib/helpers/harness/render-committed-claude-settings";
import type { AssessmentProvisioningContext } from "@/lib/types/assessments";
import { env } from "@/env";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { mintHarnessRepoToken } from "@/server/services/harness/mint-harness-repo-token";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteHarnessSettingsActivityInput = {
  context: AssessmentProvisioningContext;
  defaultBranch: string;
};

type WriteHarnessSettingsResult = {
  /** The commit that carries the capture settings, which becomes the baseline. */
  commitSha: string;
};

type ExistingSettingsFile = {
  text: string;
  /** The blob sha GitHub needs to update the file in place. */
  blobSha: string;
};

type InstallationOctokit = Awaited<
  ReturnType<typeof createInstallationOctokit>
>;

type ReadSettingsInput = {
  octokit: InstallationOctokit;
  context: AssessmentProvisioningContext;
  defaultBranch: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The settings file already on the branch, or null when the template has none. */
async function readExistingSettings({
  octokit,
  context,
  defaultBranch,
}: ReadSettingsInput): Promise<ExistingSettingsFile | null> {
  const response = await octokit.repos
    .getContent({
      owner: context.accountLogin,
      repo: context.repositoryName,
      path: HARNESS_COMMITTED_SETTINGS_PATH,
      ref: defaultBranch,
    })
    .catch((error: unknown) => {
      if (Reflect.get(error as object, "status") === 404) return null;
      throw toGithubRestError(error);
    });
  if (!response) return null;

  const { data } = response;
  if (Array.isArray(data) || data.type !== "file") {
    throw new AssessmentProvisioningError(
      `The template's ${HARNESS_COMMITTED_SETTINGS_PATH} is not a file`,
    );
  }
  return {
    text: Buffer.from(data.content, "base64").toString("utf8"),
    blobSha: data.sha,
  };
}

// A replay finds the file already written, so the baseline is recovered from the
// last commit that touched it rather than written a second time.
/** The sha of the latest commit that touched the settings file on the branch. */
async function readSettingsCommitSha({
  octokit,
  context,
  defaultBranch,
}: ReadSettingsInput): Promise<string> {
  const { data } = await octokit.repos
    .listCommits({
      owner: context.accountLogin,
      repo: context.repositoryName,
      sha: defaultBranch,
      path: HARNESS_COMMITTED_SETTINGS_PATH,
      per_page: 1,
    })
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });
  const [latest] = data;
  if (!latest) {
    throw new AssessmentProvisioningError(
      `No commit touches ${HARNESS_COMMITTED_SETTINGS_PATH}, though the file exists`,
    );
  }
  return latest.sha;
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Own-harness only. The repo token is minted and committed here and never returned
// from the step. Idempotent on replay: a file already carrying our marker is left
// as it is, so the baseline does not move under the candidate.
/** Commit the Claude Code capture settings into an own-harness assessment repository. */
export async function executeWriteHarnessSettingsActivity({
  context,
  defaultBranch,
}: WriteHarnessSettingsActivityInput): Promise<WriteHarnessSettingsResult> {
  try {
    const apiOrigin = env.WORKBENCH_API_PUBLIC_URL;
    if (!apiOrigin) {
      throw new AssessmentProvisioningError(
        "WORKBENCH_API_PUBLIC_URL is not set, so committed capture has nowhere to post",
      );
    }

    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
      repositoryNames: [context.repositoryName],
    });
    const readInput: ReadSettingsInput = { octokit, context, defaultBranch };

    const existing = await readExistingSettings(readInput);
    if (existing?.text.includes(HARNESS_COMMITTED_SETTINGS_MARKER)) {
      return { commitSha: await readSettingsCommitSha(readInput) };
    }

    const repoToken = await mintHarnessRepoToken({
      assessmentId: context.assessmentId,
      expiresAt:
        context.dueAt === null
          ? Date.now() + HARNESS_PUSH_TOKEN_TTL_MS
          : Date.parse(context.dueAt) + HARNESS_REPO_TOKEN_GRACE_MS,
    });
    const capture = renderCommittedClaudeSettings({
      apiOrigin,
      repoToken,
      disclosureVersion: context.disclosureVersion,
    });
    const settings = existing
      ? mergeHarnessSettings({ templateText: existing.text, capture })
      : capture;

    const { data } = await octokit.repos
      .createOrUpdateFileContents({
        owner: context.accountLogin,
        repo: context.repositoryName,
        path: HARNESS_COMMITTED_SETTINGS_PATH,
        message: "Add assessment capture settings",
        content: Buffer.from(
          `${JSON.stringify(settings, null, 2)}\n`,
          "utf8",
        ).toString("base64"),
        branch: defaultBranch,
        ...(existing && { sha: existing.blobSha }),
      })
      .catch((error: unknown) => {
        throw toGithubRestError(error);
      });
    if (!data.commit.sha) {
      throw new AssessmentProvisioningError(
        "GitHub did not return the capture settings commit",
      );
    }

    return { commitSha: data.commit.sha };
  } catch (error) {
    throw toInngestError(error);
  }
}
