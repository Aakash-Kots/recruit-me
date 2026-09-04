import { and, eq, isNull } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationJoinLinkInvalidError } from "@/lib/errors/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationJoinLink } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeJoinLinkInput = {
  organizationId: string;
  actorUserId: string;
  joinLinkId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Stop a join link admitting anyone else; existing members are unaffected. */
export async function revokeJoinLink({
  organizationId,
  actorUserId,
  joinLinkId,
  database = db,
}: RevokeJoinLinkInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const revoked = await database
    .update(organizationJoinLink)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(organizationJoinLink.id, joinLinkId),
        eq(organizationJoinLink.organizationId, organizationId),
        isNull(organizationJoinLink.revokedAt),
      ),
    )
    .returning({ id: organizationJoinLink.id });
  if (revoked.length === 0) throw new OrganizationJoinLinkInvalidError();
}
