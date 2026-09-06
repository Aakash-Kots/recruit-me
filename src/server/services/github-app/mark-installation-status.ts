import { eq } from "drizzle-orm";
import type { GithubInstallationStatus } from "@/lib/enums/github-app";
import type { GithubGrantedPermissions } from "@/lib/types/github-app";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAppInstallation } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkGithubInstallationStatusInput = {
  /** GitHub's installation id, the only identifier a webhook carries. */
  installationId: string;
  status: GithubInstallationStatus;
  /** Rewritten alongside the status when the payload carries a fresh map. */
  grantedPermissions?: GithubGrantedPermissions;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Returns false rather than throwing for an installation this platform never
// connected: GitHub delivers events for every installation of the App, and one
// belonging to nobody here is a delivery to ignore, not a run to fail.
/** Move an installation's status, reporting whether a row matched. */
export async function markGithubInstallationStatus({
  installationId,
  status,
  grantedPermissions,
  database = db,
}: MarkGithubInstallationStatusInput): Promise<boolean> {
  const updated = await database
    .update(githubAppInstallation)
    .set({
      status,
      ...(grantedPermissions === undefined ? {} : { grantedPermissions }),
    })
    .where(eq(githubAppInstallation.installationId, installationId))
    .returning({ id: githubAppInstallation.id });

  return updated.length > 0;
}
