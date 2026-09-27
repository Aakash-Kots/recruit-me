import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { readAvailableRoleBriefs } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAvailableRoleBriefsInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The briefs a manager could add to a role: non-archived and not on it yet, newest first. */
export async function listAvailableRoleBriefs({
  organizationId,
  actorUserId,
  roleId,
  database = dbRead,
}: ListAvailableRoleBriefsInput): Promise<AssessmentBriefSummary[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return readAvailableRoleBriefs({ organizationId, roleId, database });
}
