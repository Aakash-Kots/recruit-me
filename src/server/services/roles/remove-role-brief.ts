import { and, asc, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefNotOnRoleError } from "@/lib/errors/assessments";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { role, roleBrief } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RemoveRoleBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One brief rather than the whole list, so a removal never undoes a reorder
// saved in settings meanwhile. Assessments already issued from it keep it.
/** Take one brief off a role, closing the gap it leaves in the order. */
export async function removeRoleBrief({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  database = db,
}: RemoveRoleBriefServiceInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  await database.transaction(async (transaction) => {
    // The same lock setRoleBriefs and appendRoleBrief take, so positions are
    // renumbered against a list nobody else is changing.
    const [roleRow] = await transaction
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.id, roleId), eq(role.organizationId, organizationId)))
      .limit(1)
      .for("update");
    if (!roleRow) throw new RoleNotFoundError();

    const [removed] = await transaction
      .delete(roleBrief)
      .where(and(eq(roleBrief.roleId, roleId), eq(roleBrief.briefId, briefId)))
      .returning({ id: roleBrief.id });
    if (!removed) throw new BriefNotOnRoleError();

    const remaining = await transaction
      .select({ id: roleBrief.id, position: roleBrief.position })
      .from(roleBrief)
      .where(eq(roleBrief.roleId, roleId))
      .orderBy(asc(roleBrief.position));
    for (const [position, entry] of remaining.entries()) {
      if (entry.position === position) continue;
      await transaction
        .update(roleBrief)
        .set({ position })
        .where(eq(roleBrief.id, entry.id));
    }
  });
}
