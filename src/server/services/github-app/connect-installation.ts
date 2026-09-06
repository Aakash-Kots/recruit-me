import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import {
  GithubInstallationAlreadyConnectedError,
  GithubInstallationNotFoundError,
  GithubRestError,
} from "@/lib/errors/github";
import { OrganizationNotFoundError } from "@/lib/errors/organizations";
import { toGithubAccountType } from "@/lib/helpers/github-app/to-account-type";
import { toGrantedPermissions } from "@/lib/helpers/github-app/to-granted-permissions";
import type { GithubInstallationSummary } from "@/lib/types/github-app";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAppInstallation, organization } from "@/server/db/schema";
import { createUserOctokit } from "@/server/github/app-auth";
import { toGithubRestError } from "@/server/github/to-github-rest-error";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectGithubInstallationInput = {
  organizationId: string;
  actorUserId: string;
  /** The `installation_id` GitHub put on the callback, not yet trusted. */
  installationId: string;
  /** The OAuth `code` that proves who is returning from the install. */
  userAuthorizationCode: string;
  database?: DbOrTransaction;
};

type ConnectGithubInstallationResult = {
  installation: GithubInstallationSummary;
  /** Returned so the callback can redirect without a second lookup. */
  organizationSlug: string;
};

type AdministeredInstallation = {
  id: number;
  account: unknown;
  target_type?: string;
  permissions?: unknown;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readAccountLogin(account: unknown): string {
  if (typeof account !== "object" || account === null) {
    throw new GithubRestError("GitHub returned an installation with no account");
  }
  // Organization and user accounts carry `login`; an enterprise account carries
  // `slug` instead, and the App can be installed on one.
  const login = Reflect.get(account, "login") ?? Reflect.get(account, "slug");
  if (typeof login !== "string" || login === "") {
    throw new GithubRestError("GitHub returned an account with no login");
  }
  return login;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The `installation_id` on the callback is attacker-controlled — the ids are
// small sequential integers — so it is checked against the installations the
// returning person actually administers before anything is written. The signed
// state proves which workspace; only this proves which installation.
/** Bind an App installation the connecting person administers to their workspace. */
export async function connectGithubInstallation({
  organizationId,
  actorUserId,
  installationId,
  userAuthorizationCode,
  database = db,
}: ConnectGithubInstallationInput): Promise<ConnectGithubInstallationResult> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [workspace] = await database
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  if (workspace === undefined) throw new OrganizationNotFoundError();

  const octokit = await createUserOctokit({ code: userAuthorizationCode });

  // Paginated because someone administering more than a page of installations
  // would otherwise be told their own installation is not theirs.
  const administered = await octokit
    .paginate<AdministeredInstallation>("GET /user/installations", {
      per_page: 100,
    })
    .catch((error: unknown) => {
      throw toGithubRestError(error);
    });

  const match = administered.find(
    (entry) => String(entry.id) === installationId,
  );
  // Deliberately "not found" rather than "not yours": accurate from the caller's
  // side, and it does not confirm to a prober that the id exists.
  if (match === undefined) throw new GithubInstallationNotFoundError();

  const existing = await database
    .select({ organizationId: githubAppInstallation.organizationId })
    .from(githubAppInstallation)
    .where(eq(githubAppInstallation.installationId, installationId))
    .limit(1);
  if (existing[0] !== undefined && existing[0].organizationId !== organizationId) {
    throw new GithubInstallationAlreadyConnectedError();
  }

  const facts = {
    accountLogin: readAccountLogin(match.account),
    accountType: toGithubAccountType(match.target_type ?? ""),
    grantedPermissions: toGrantedPermissions(match.permissions),
  };

  const [row] = await database
    .insert(githubAppInstallation)
    .values({
      organizationId,
      installationId,
      status: GithubInstallationStatus.Active,
      connectedByUserId: actorUserId,
      ...facts,
    })
    .onConflictDoUpdate({
      target: githubAppInstallation.organizationId,
      set: {
        installationId,
        status: GithubInstallationStatus.Active,
        connectedByUserId: actorUserId,
        ...facts,
      },
    })
    .returning({ connectedAt: githubAppInstallation.createdAt });

  if (row === undefined) throw new GithubRestError("Could not save the installation");

  return {
    organizationSlug: workspace.slug,
    installation: {
      installationId,
      status: GithubInstallationStatus.Active,
      connectedAt: row.connectedAt,
      ...facts,
    },
  };
}
