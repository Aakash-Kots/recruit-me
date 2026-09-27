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

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  title: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Titled here and written on its own page, because the brief is too much to ask
// for in a dialog.
/** Start a draft brief in a workspace. */
export async function createBrief({
  organizationId,
  actorUserId,
  title,
  database = db,
}: CreateBriefServiceInput): Promise<AssessmentBrief> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [created] = await database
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

  return created;
}
