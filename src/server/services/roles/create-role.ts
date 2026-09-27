import type { RoleCategory } from "@/lib/enums/roles";
import { RoleWriteError } from "@/lib/errors/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { role } from "@/server/db/schema";
import type { Role } from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateRoleServiceInput = {
  organizationId: string;
  actorUserId: string;
  name: string;
  description: string | null;
  category: RoleCategory;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Open a role in a workspace. */
export async function createRole({
  organizationId,
  actorUserId,
  name,
  description,
  category,
  database = db,
}: CreateRoleServiceInput): Promise<Role> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [created] = await database
    .insert(role)
    .values({
      organizationId,
      name,
      description,
      category,
      createdByUserId: actorUserId,
    })
    .returning();
  if (!created) throw new RoleWriteError();

  return created;
}
