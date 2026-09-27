import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefWriteError } from "@/lib/errors/assessments";
import type { CreateBriefInput } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import type { AssessmentBrief } from "@/server/db/types";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { appendRoleAssessment } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  title: string;
  /** A role the draft goes straight onto in the same transaction, and how it gives it out. */
  role?: CreateBriefInput["role"];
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
  role,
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
        createdByUserId: actorUserId,
      })
      .returning();
    if (!created) throw new BriefWriteError();

    if (role !== undefined) {
      await appendRoleAssessment({
        organizationId,
        actorUserId,
        roleId: role.roleId,
        briefId: created.id,
        settings: role.settings,
        transaction,
      });
    }
    return created;
  });
}
