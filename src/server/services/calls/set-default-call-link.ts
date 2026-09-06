import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { CallLinkNotFoundError, CallWriteError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationCallLink } from "@/server/db/schema";
import { lockOrganizationForCallLinks } from "@/server/services/calls/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { isUniqueViolation } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetDefaultCallLinkInput = {
  organizationId: string;
  actorUserId: string;
  callLinkId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Make one saved link the one the schedule form preselects. */
export async function setDefaultCallLink({
  organizationId,
  actorUserId,
  callLinkId,
  database = db,
}: SetDefaultCallLinkInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  try {
    await database.transaction(async (transaction) => {
      await lockOrganizationForCallLinks({ organizationId, database: transaction });

      // Cleared before the promotion: the partial unique index allows one
      // default per workspace, so the reverse order collides with the incumbent.
      await transaction
        .update(organizationCallLink)
        .set({ isDefault: false })
        .where(
          and(
            eq(organizationCallLink.organizationId, organizationId),
            ne(organizationCallLink.id, callLinkId),
          ),
        );

      const [updated] = await transaction
        .update(organizationCallLink)
        .set({ isDefault: true })
        .where(
          and(
            eq(organizationCallLink.id, callLinkId),
            eq(organizationCallLink.organizationId, organizationId),
          ),
        )
        .returning({ id: organizationCallLink.id });
      if (!updated) throw new CallLinkNotFoundError();
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new CallWriteError();
    throw error;
  }
}
