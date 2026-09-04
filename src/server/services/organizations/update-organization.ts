import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrganizationNotFoundError } from "@/lib/errors/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organization } from "@/server/db/schema";
import type { Organization } from "@/server/db/types";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateOrganizationInput = {
  organizationId: string;
  actorUserId: string;
  name: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rename a workspace on behalf of one of its managers. */
export async function updateOrganization({
  organizationId,
  actorUserId,
  name,
  database = db,
}: UpdateOrganizationInput): Promise<Organization> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [updated] = await database
    .update(organization)
    .set({ name })
    .where(eq(organization.id, organizationId))
    .returning();
  if (!updated) throw new OrganizationNotFoundError();
  return updated;
}
