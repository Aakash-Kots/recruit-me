import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import {
  GithubInstallationNotFoundError,
  GithubResourceNotFoundError,
} from "@/lib/errors/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAppInstallation } from "@/server/db/schema";
import { createAppOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { markGithubInstallationStatus } from "@/server/services/github-app/mark-installation-status";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DisconnectGithubInstallationInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The App is uninstalled rather than merely forgotten: leaving it installed on
// someone's GitHub account while this app says "disconnected" is the confusing
// state. The row is marked removed, never deleted, because assessment
// repositories will reference it.
/** Uninstall the workspace's App installation and mark its row removed. */
export async function disconnectGithubInstallation({
  organizationId,
  actorUserId,
  database = db,
}: DisconnectGithubInstallationInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [row] = await database
    .select({ installationId: githubAppInstallation.installationId })
    .from(githubAppInstallation)
    .where(eq(githubAppInstallation.organizationId, organizationId))
    .limit(1);
  if (row === undefined) throw new GithubInstallationNotFoundError();

  try {
    await createAppOctokit().request(
      "DELETE /app/installations/{installation_id}",
      { installation_id: Number(row.installationId) },
    );
  } catch (error) {
    const mapped = toGithubRestError(error);
    // An installation GitHub has already lost is the state this is aiming for.
    if (!(mapped instanceof GithubResourceNotFoundError)) throw mapped;
  }

  await markGithubInstallationStatus({
    installationId: row.installationId,
    status: GithubInstallationStatus.Removed,
    database,
  });
}
