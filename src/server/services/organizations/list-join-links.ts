import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { JoinLinkSummary } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationJoinLink } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListJoinLinksInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Managers only: a link is a standing invitation, and listing one is the same
// as being able to hand it out.
/** A workspace's join links that can still be used, newest first. */
export async function listJoinLinks({
  organizationId,
  actorUserId,
  database = db,
}: ListJoinLinksInput): Promise<JoinLinkSummary[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const rows = await database
    .select({
      id: organizationJoinLink.id,
      token: organizationJoinLink.token,
      role: organizationJoinLink.role,
      useCount: organizationJoinLink.useCount,
      expiresAt: organizationJoinLink.expiresAt,
      createdAt: organizationJoinLink.createdAt,
    })
    .from(organizationJoinLink)
    .where(
      and(
        eq(organizationJoinLink.organizationId, organizationId),
        isNull(organizationJoinLink.revokedAt),
        or(
          isNull(organizationJoinLink.expiresAt),
          gt(organizationJoinLink.expiresAt, new Date()),
        ),
      ),
    )
    .orderBy(desc(organizationJoinLink.createdAt));

  return rows.map((row) => ({ ...row, role: toOrganizationRole(row.role) }));
}
