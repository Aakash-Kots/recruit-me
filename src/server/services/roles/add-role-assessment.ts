import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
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
  briefId: string;
  settings: RoleAssessmentSettings;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One assessment rather than the whole list, so an add from the role page can
// never undo a reorder someone else just saved in settings. A draft brief may
// go on; only an archived one is refused.
/** Add one brief to the end of a role's assessments, with how the role gives it out. */
export async function addRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  settings,
  database = db,
}: AddRoleAssessmentServiceInput): Promise<RoleAssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const brief = await findBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!brief) throw new BriefNotFoundError();
    if (brief.status === AssessmentBriefStatus.Archived) {
      throw new BriefNotActiveError("An archived brief can't be added to a role");
    }

    const row = await appendRoleAssessment({
      organizationId,
      actorUserId,
      roleId,
      briefId,
      settings,
      transaction,
    });
    return toRoleAssessmentSummary({ row, brief });
  });
}
