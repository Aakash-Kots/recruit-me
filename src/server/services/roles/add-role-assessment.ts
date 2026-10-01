import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type {
  RoleAssessmentSettings,
  SimulationExercise,
} from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  appendRoleAssessment,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  title: string;
  settings: RoleAssessmentSettings;
  exercises: SimulationExercise[] | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One assessment rather than the whole list, so an add from the role page can
// never undo a reorder someone else just saved in settings. It starts as an
// empty draft, written on its own page.
/** Add a draft assessment to the end of a role's assessments, with how the role gives it out. */
export async function addRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  title,
  settings,
  exercises,
  database = db,
}: AddRoleAssessmentServiceInput): Promise<RoleAssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const row = await appendRoleAssessment({
      organizationId,
      actorUserId,
      roleId,
      title,
      settings,
      exercises,
      transaction,
    });
    return toRoleAssessmentSummary(row);
  });
}
