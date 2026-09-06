import type { Octokit } from "@octokit/rest";
import { GithubAccountType } from "@/lib/enums/github-app";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type {
  AssessmentProvisioningContext,
  AssessmentRepositoryProvisionResult,
} from "@/lib/types/assessments";
import { db } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findAssessmentRepository } from "@/server/services/assessments/helpers";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateAssessmentRepositoryActivityInput = {
  context: AssessmentProvisioningContext;
};

type RepositoryFacts = {
  githubRepoId: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
};

type GithubRepositoryResponse = {
  id: number;
  full_name: string;
  html_url: string;
  default_branch: string;
};

type CreateRepositoryInput = {
  octokit: Octokit;
  context: AssessmentProvisioningContext;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The repository's own default_branch is used rather than an assumption, because
// a template can carry any default and 07 diffs against it.
/** Flatten GitHub's repository response into the facts the workflow records. */
function toRepositoryFacts(data: GithubRepositoryResponse): RepositoryFacts {
  return {
    githubRepoId: String(data.id),
    fullName: data.full_name,
    htmlUrl: data.html_url,
    defaultBranch: data.default_branch,
  };
}

// A 404 is the expected answer for a repository that has not been created yet;
// any other status is a real failure the caller translates and retries or fails.
/** Read an existing repository by name, or null when GitHub has none. */
async function findExistingRepository(
  octokit: Octokit,
  ownerLogin: string,
  repositoryName: string,
): Promise<RepositoryFacts | null> {
  try {
    const { data } = await octokit.repos.get({
      owner: ownerLogin,
      repo: repositoryName,
    });
    return toRepositoryFacts(data);
  } catch (error) {
    if (Reflect.get(error as object, "status") === 404) return null;
    throw toGithubRestError(error);
  }
}

// The generated repository's first commit may lag creation, so a missing head is
// treated as no baseline rather than an error; 07 tolerates a null baseline.
/** Read the head commit of a repository's default branch, or null. */
async function readDefaultBranchHead(
  octokit: Octokit,
  ownerLogin: string,
  repositoryName: string,
  defaultBranch: string,
): Promise<string | null> {
  try {
    const { data } = await octokit.repos.getBranch({
      owner: ownerLogin,
      repo: repositoryName,
      branch: defaultBranch,
    });
    return data.commit.sha;
  } catch {
    return null;
  }
}

// Template generation covers both account kinds; a blank repository takes the
// org or user endpoint. Every repository is private, the whole point of a
// candidate's work living in the company's account.
/** Create the repository on GitHub, from a template or blank. */
async function createRepository({
  octokit,
  context,
}: CreateRepositoryInput): Promise<RepositoryFacts> {
  try {
    if (context.templateRepositoryFullName !== null) {
      const template = splitRepositoryFullName(
        context.templateRepositoryFullName,
      );
      const { data } = await octokit.repos.createUsingTemplate({
        template_owner: template.ownerLogin,
        template_repo: template.repositoryName,
        owner: context.accountLogin,
        name: context.repositoryName,
        private: true,
      });
      return toRepositoryFacts(data);
    }

    if (context.accountType === GithubAccountType.Organization) {
      const { data } = await octokit.repos.createInOrg({
        org: context.accountLogin,
        name: context.repositoryName,
        private: true,
      });
      return toRepositoryFacts(data);
    }

    const { data } = await octokit.repos.createForAuthenticatedUser({
      name: context.repositoryName,
      private: true,
    });
    return toRepositoryFacts(data);
  } catch (error) {
    throw toGithubRestError(error);
  }
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Idempotent on replay: an already-recorded or already-existing repository is
// reused rather than duplicated, so a second run finds the first run's work. A
// templated repository carries its own history and baseline; a blank one is left
// empty for write-brief to seed.
/** Create, or find, the private repository for one assessment. */
export async function executeCreateAssessmentRepositoryActivity({
  context,
}: CreateAssessmentRepositoryActivityInput): Promise<AssessmentRepositoryProvisionResult> {
  try {
    const wasTemplated = context.templateRepositoryFullName !== null;

    const existingRow = await findAssessmentRepository({
      assessmentId: context.assessmentId,
      database: db,
    });
    if (existingRow) {
      return {
        githubRepoId: existingRow.githubRepoId,
        fullName: existingRow.fullName,
        htmlUrl: existingRow.htmlUrl,
        defaultBranch: existingRow.defaultBranch,
        baselineSha: existingRow.baselineSha,
        wasTemplated,
      };
    }

    // Account-wide because the repository does not exist yet, so a token narrowed
    // to its name could not be minted.
    const octokit = await createInstallationOctokit({
      installationId: context.installationId,
    });

    const existing = await findExistingRepository(
      octokit,
      context.accountLogin,
      context.repositoryName,
    );
    const facts = existing ?? (await createRepository({ octokit, context }));

    const baselineSha = wasTemplated
      ? await readDefaultBranchHead(
          octokit,
          context.accountLogin,
          context.repositoryName,
          facts.defaultBranch,
        )
      : null;

    return { ...facts, baselineSha, wasTemplated };
  } catch (error) {
    throw toInngestError(error);
  }
}
