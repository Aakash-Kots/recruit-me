import { addMinutes } from "date-fns";
import {
  HARNESS_COMMITTED_SETTINGS_MARKER,
  HARNESS_COMMITTED_SETTINGS_PATH,
  HARNESS_PUSH_TOKEN_TTL_MS,
  HARNESS_REPO_TOKEN_GRACE_MS,
} from "@/lib/constants/harness";
import { GitTreeEntryType } from "@/lib/enums/github";
import { AssessmentProvisioningError } from "@/lib/errors/assessments";
import { buildHarnessCaptureTreeEntries } from "@/lib/helpers/harness/build-harness-capture-tree-entries";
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

// A timed row has no due date yet, but it can't run past a Start at the last
// moment of its window plus the full limit, so the token outlives any clock.
/** When the committed settings' repo token expires, as epoch milliseconds. */
function resolveRepoTokenExpiresAt(
  context: AssessmentProvisioningContext,
): number {
  if (context.dueAt !== null) {
    return Date.parse(context.dueAt) + HARNESS_REPO_TOKEN_GRACE_MS;
  }
  if (context.startBy !== null && context.timeLimitMinutes !== null) {
    const latestDueAt = addMinutes(
      Date.parse(context.startBy),
      context.timeLimitMinutes,
    );
    return latestDueAt.getTime() + HARNESS_REPO_TOKEN_GRACE_MS;
  }
  return Date.now() + HARNESS_PUSH_TOKEN_TTL_MS;
}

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
  return { text: Buffer.from(data.content, "base64").toString("utf8") };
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
// as it is, so the baseline does not move under the candidate. The ref only moves
// fast-forward, so a racing replay fails here and its retry finds the marker.
/** Commit the Claude Code capture settings and snapshot script into an own-harness repository. */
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
      expiresAt: resolveRepoTokenExpiresAt(context),
    });
    const capture = renderCommittedClaudeSettings({
      apiOrigin,
      repoToken,
      disclosureVersion: context.disclosureVersion,
    });
    const settings = existing
      ? mergeHarnessSettings({ templateText: existing.text, capture })
      : capture;

    const entries = buildHarnessCaptureTreeEntries({
      settings,
      apiOrigin,
      repoToken,
      disclosureVersion: context.disclosureVersion,
    });

    const repository = {
      owner: context.accountLogin,
      repo: context.repositoryName,
    };
    const branchRef = `heads/${defaultBranch}`;
    const commit = await (async () => {
      const { data: ref } = await octokit.git.getRef({
        ...repository,
        ref: branchRef,
      });
      const { data: parent } = await octokit.git.getCommit({
        ...repository,
        commit_sha: ref.object.sha,
      });
      const { data: tree } = await octokit.git.createTree({
        ...repository,
        base_tree: parent.tree.sha,
        tree: entries.map((entry) => ({ ...entry, type: GitTreeEntryType.Blob })),
      });
      const { data: created } = await octokit.git.createCommit({
        ...repository,
        message: "Add assessment capture settings",
        tree: tree.sha,
        parents: [parent.sha],
      });
      await octokit.git.updateRef({
        ...repository,
        ref: branchRef,
        sha: created.sha,
        force: false,
      });
      return created;
    })().catch((error: unknown) => {
      throw toGithubRestError(error);
    });

    return { commitSha: commit.sha };
  } catch (error) {
    throw toInngestError(error);
  }
}
