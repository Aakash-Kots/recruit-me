import { eq } from "drizzle-orm";
import { toGithubAccountType } from "@/lib/helpers/github-app/to-account-type";
import { toStoredInstallationStatus } from "@/lib/helpers/github-app/to-stored-installation-status";
import type { GithubInstallationSummary } from "@/lib/types/github-app";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAppInstallation } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindGithubInstallationInput = {
  organizationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Ungated: the settings panel is already behind the manager-role check that
// renders it, and the overview's checklist shows any member only whether the
// workspace is connected and to which account.
/** The workspace's App installation as the settings panel and overview display it. */
export async function findGithubInstallation({
  organizationId,
  database = db,
}: FindGithubInstallationInput): Promise<GithubInstallationSummary | null> {
  const [row] = await database
    .select({
      installationId: githubAppInstallation.installationId,
      accountLogin: githubAppInstallation.accountLogin,
      accountType: githubAppInstallation.accountType,
      status: githubAppInstallation.status,
      grantedPermissions: githubAppInstallation.grantedPermissions,
      connectedAt: githubAppInstallation.createdAt,
    })
    .from(githubAppInstallation)
    .where(eq(githubAppInstallation.organizationId, organizationId))
    .limit(1);

  if (row === undefined) return null;

  return {
    ...row,
    accountType: toGithubAccountType(row.accountType),
    status: toStoredInstallationStatus(row.status),
  };
}
