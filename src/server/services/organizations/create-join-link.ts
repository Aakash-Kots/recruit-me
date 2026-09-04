import {
  ORGANIZATION_JOIN_LINK_DEFAULT_TTL_SECONDS,
  ORGANIZATION_MANAGER_ROLES,
} from "@/lib/constants/organizations";
import type { OrganizationRole } from "@/lib/enums/organizations";
import { OrganizationProvisioningError } from "@/lib/errors/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { JoinLinkSummary } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationJoinLink } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateJoinLinkInput = {
  organizationId: string;
  actorUserId: string;
  role: OrganizationRole;
  /** Null takes the default lifetime; links never live forever. */
  expiresInSeconds: number | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Mint an open join link that grants one role to whoever follows it. */
export async function createJoinLink({
  organizationId,
  actorUserId,
  role,
  expiresInSeconds,
  database = db,
}: CreateJoinLinkInput): Promise<JoinLinkSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const ttlSeconds = expiresInSeconds ?? ORGANIZATION_JOIN_LINK_DEFAULT_TTL_SECONDS;
  const [created] = await database
    .insert(organizationJoinLink)
    .values({
      organizationId,
      role,
      createdByUserId: actorUserId,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    })
    .returning();
  if (!created) throw new OrganizationProvisioningError();

  return {
    id: created.id,
    token: created.token,
    role: toOrganizationRole(created.role),
    useCount: created.useCount,
    expiresAt: created.expiresAt,
    createdAt: created.createdAt,
  };
}
