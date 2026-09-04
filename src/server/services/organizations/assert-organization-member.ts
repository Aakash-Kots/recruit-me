import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import type { DbOrTransaction } from "@/server/db/client";
import type { OrganizationMember } from "@/server/db/types";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssertOrganizationMemberInput = {
  organizationId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The first line of every workspace-scoped service: a caller who is not in the
// workspace learns nothing about it, not even that it exists.
/** The user's membership row, or a typed error when they are not a member. */
export async function assertOrganizationMember(
  input: AssertOrganizationMemberInput,
): Promise<OrganizationMember> {
  const membership = await findOrganizationMember(input);
  if (!membership) throw new OrganizationMembershipRequiredError();
  return membership;
}
