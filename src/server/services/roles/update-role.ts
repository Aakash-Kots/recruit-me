import { and, eq } from "drizzle-orm";
import type { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { role } from "@/server/db/schema";
import type { Role } from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRoleServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  name: string;
  description: string | null;
  status: RoleStatus;
  category: RoleCategory;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rename a role, rewrite its description, change its category, or open and close it. */
export async function updateRole({
  organizationId,
  actorUserId,
  roleId,
  name,
  description,
  status,
  category,
  database = db,
}: UpdateRoleServiceInput): Promise<Role> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [updated] = await database
    .update(role)
    .set({ name, description, status, category })
    .where(
      and(
        eq(role.id, roleId),
        eq(role.organizationId, organizationId),
      ),
    )
    .returning();
  if (!updated) throw new RoleNotFoundError();

  return updated;
}
