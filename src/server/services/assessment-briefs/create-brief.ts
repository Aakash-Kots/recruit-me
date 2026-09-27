import {
  ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS,
} from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefWriteError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import type { AssessmentBrief } from "@/server/db/types";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { appendRoleBrief } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  title: string;
  /** A role the draft goes straight onto, in the same transaction. */
  roleId?: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Titled here and written on its own page, because the brief is too much to ask
// for in a dialog. Given a role, the draft is on it before the editor opens.
/** Start a draft brief in a workspace, optionally already on one of its roles. */
export async function createBrief({
  organizationId,
  actorUserId,
  title,
  roleId,
  database = db,
}: CreateBriefServiceInput): Promise<AssessmentBrief> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const [created] = await transaction
      .insert(assessmentBrief)
      .values({
        organizationId,
        title,
        body: "",
        expectedHours: ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS,
        deadlineDays: ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS,
        createdByUserId: actorUserId,
      })
      .returning();
    if (!created) throw new BriefWriteError();

    if (roleId !== undefined) {
      await appendRoleBrief({
        organizationId,
        actorUserId,
        roleId,
        briefId: created.id,
        transaction,
      });
    }
    return created;
  });
}
