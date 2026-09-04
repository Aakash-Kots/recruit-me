import type { OrganizationRole } from "@/lib/enums/organizations";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { DbOrTransaction } from "@/server/db/client";
import type { OrganizationMember } from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssertOrganizationRoleInput = {
  organizationId: string;
  userId: string;
  allowedRoles: readonly OrganizationRole[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The user's membership row, or a typed error unless their role is allowed. */
export async function assertOrganizationRole({
  organizationId,
  userId,
  allowedRoles,
  database,
}: AssertOrganizationRoleInput): Promise<OrganizationMember> {
  const membership = await assertOrganizationMember({
    organizationId,
    userId,
    database,
  });
  if (!allowedRoles.includes(toOrganizationRole(membership.role))) {
    throw new OrganizationRoleRequiredError();
  }
  return membership;
}
