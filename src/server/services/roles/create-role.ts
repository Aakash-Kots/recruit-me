import { DEFAULT_ROLE_STAGES } from "@/lib/constants/roles";
import type { RoleCategory } from "@/lib/enums/roles";
import { RoleWriteError } from "@/lib/errors/roles";
import { repositionStages } from "@/lib/helpers/roles/reposition-stages";
import { db, type DbOrTransaction } from "@/server/db/client";
import { role, roleStage } from "@/server/db/schema";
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

/** Open a role in a workspace, already carrying the default stages. */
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

  return database.transaction(async (transaction) => {
    const [created] = await transaction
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

    await transaction.insert(roleStage).values(
      repositionStages([...DEFAULT_ROLE_STAGES]).map((stage) => ({
        roleId: created.id,
        name: stage.name,
        kind: stage.kind,
        position: stage.position,
      })),
    );

    return created;
  });
}
