import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import { TemplateRepositoryInvalidError } from "@/lib/errors/assessments";
import {
  GithubInstallationNotFoundError,
  GithubResourceNotFoundError,
} from "@/lib/errors/github";
import type { TemplateRepositoryCheck } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { createInstallationOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ValidateTemplateRepositoryServiceInput = {
  organizationId: string;
  actorUserId: string;
  templateRepositoryFullName: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Checked while the brief is being written rather than when provisioning runs from
// it, so a typo costs a blur instead of a candidate's first hour. GitHub can
// un-template or archive a repository afterwards, so provisioning re-checks.
/** Confirm a repository is a template the workspace's installation can use. */
export async function validateTemplateRepository({
  organizationId,
  actorUserId,
  templateRepositoryFullName,
  database = db,
}: ValidateTemplateRepositoryServiceInput): Promise<TemplateRepositoryCheck> {
  // Manager-gated because it spends the workspace's installation rate limit.
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [ownerLogin, repositoryName] = templateRepositoryFullName.split("/");
  if (
    ownerLogin === undefined ||
    repositoryName === undefined ||
    ownerLogin === "" ||
    repositoryName === ""
  ) {
    throw new TemplateRepositoryInvalidError(
      "Enter the repository as owner/name",
    );
  }

  const installation = await findGithubInstallation({
    organizationId,
    database,
  });
  if (!installation) {
    throw new GithubInstallationNotFoundError(
      "Connect GitHub in workspace settings before choosing a template repository",
    );
  }
  // Checked before a token is minted: the token cache in app-auth.ts lags
  // revocation by up to an hour, so a working token is not evidence of a live
  // installation.
  if (installation.status !== GithubInstallationStatus.Active) {
    throw new GithubInstallationNotFoundError(
      "Reconnect GitHub in workspace settings before choosing a template repository",
    );
  }

  // An installation token can only ever see repositories on its own account, so
  // this is exact rather than a guess — and it costs no request, which is what
  // keeps "wrong account" a different message from "cannot see it".
  if (ownerLogin.toLowerCase() !== installation.accountLogin.toLowerCase()) {
    throw new TemplateRepositoryInvalidError(
      `${ownerLogin} is not the account this workspace installed the GitHub App on. Use a repository under ${installation.accountLogin}.`,
    );
  }

  // Deliberately account-wide rather than narrowed to this repository: with a
  // selected-repositories installation, narrowing fails at the token mint
  // instead of the read, which would give one mistake two error shapes.
  const octokit = await createInstallationOctokit({
    installationId: installation.installationId,
  });

  const repository = await octokit.rest.repos
    .get({ owner: ownerLogin, repo: repositoryName })
    .catch((error: unknown) => {
      const mapped = toGithubRestError(error);
      // GitHub hides what an installation cannot see behind a 404, so missing,
      // private-and-unselected and renamed all land here and the message says
      // so. Everything else — a rate limit, a bad token — is not a typo and
      // must not read like one.
      if (mapped instanceof GithubResourceNotFoundError) {
        throw new TemplateRepositoryInvalidError(
          `The GitHub App installation cannot see ${ownerLogin}/${repositoryName}. Add it under the installation's repository access, or check the spelling.`,
        );
      }
      throw mapped;
    });

  if (repository.data.is_template !== true) {
    throw new TemplateRepositoryInvalidError(
      `${repository.data.full_name} is not a template repository. Turn on "Template repository" in its settings on GitHub.`,
    );
  }
  if (repository.data.archived) {
    throw new TemplateRepositoryInvalidError(
      `${repository.data.full_name} is archived, so GitHub cannot generate a repository from it.`,
    );
  }

  // GitHub's own casing, because owner and repository names are matched
  // case-insensitively on read and exactly on the generate endpoint.
  return {
    fullName: repository.data.full_name,
    ownerLogin: repository.data.owner.login,
    isPrivate: repository.data.private,
    defaultBranch: repository.data.default_branch,
  };
}
