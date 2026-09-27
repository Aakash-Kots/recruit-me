import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  findBriefForOrganization,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { appendRoleBrief } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One brief rather than the whole list, so an add from the role page can never
// undo a reorder someone else just saved in settings. A draft may go on; only
// an archived brief is refused.
/** Add one brief to the end of a role's list. */
export async function addRoleBrief({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  database = db,
}: AddRoleBriefServiceInput): Promise<AssessmentBriefSummary> {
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

    await appendRoleBrief({
      organizationId,
      actorUserId,
      roleId,
      briefId,
      transaction,
    });
    return toAssessmentBriefSummary(brief);
  });
}
