import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  OrganizationLastOwnerError,
  OrganizationMemberNotFoundError,
  OrganizationRoleRequiredError,
} from "@/lib/errors/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member } from "@/server/db/schema";
import type { OrganizationMember } from "@/server/db/types";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateMemberRoleInput = {
  organizationId: string;
  actorUserId: string;
  memberId: string;
  role: OrganizationRole;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Change one member's role, keeping ownership in owners' hands. */
export async function updateMemberRole({
  organizationId,
  actorUserId,
  memberId,
  role,
  database = db,
}: UpdateMemberRoleInput): Promise<OrganizationMember> {
  return database.transaction(async (transaction) => {
    const actor = await assertOrganizationRole({
      organizationId,
      userId: actorUserId,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
      database: transaction,
    });

    const [target] = await transaction
      .select()
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
      .limit(1);
    if (!target) throw new OrganizationMemberNotFoundError();

    const actorRole = toOrganizationRole(actor.role);
    const targetRole = toOrganizationRole(target.role);

    // Ownership moves only between owners: an admin can neither hand it out
    // nor take it away.
    if (
      actorRole !== OrganizationRole.Owner &&
      (role === OrganizationRole.Owner || targetRole === OrganizationRole.Owner)
    ) {
      throw new OrganizationRoleRequiredError();
    }

    if (targetRole === OrganizationRole.Owner && role !== OrganizationRole.Owner) {
      const [anotherOwner] = await transaction
        .select({ id: member.id })
        .from(member)
        .where(
          and(
            eq(member.organizationId, organizationId),
            eq(member.role, OrganizationRole.Owner),
            ne(member.id, memberId),
          ),
        )
        .limit(1);
      if (!anotherOwner) throw new OrganizationLastOwnerError();
    }

    const [updated] = await transaction
      .update(member)
      .set({ role })
      .where(eq(member.id, memberId))
      .returning();
    if (!updated) throw new OrganizationMemberNotFoundError();
    return updated;
  });
}
