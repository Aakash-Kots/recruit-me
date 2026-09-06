import {
  ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS,
  DEFAULT_RUBRIC_CRITERIA,
} from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefWriteError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, assessmentRubricCriterion } from "@/server/db/schema";
import type { AssessmentBrief } from "@/server/db/types";
import { repositionRubricCriteria } from "@/server/services/assessment-briefs/helpers";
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

// Titled here and written on its own page, because the brief and its rubric are
// too much to ask for in a dialog.
/** Start a brief in a workspace, already carrying the default rubric. */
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

    await transaction.insert(assessmentRubricCriterion).values(
      repositionRubricCriteria([...DEFAULT_RUBRIC_CRITERIA]).map(
        (criterion) => ({
          briefId: created.id,
          briefVersion: created.version,
          title: criterion.title,
          description: criterion.description,
          weight: criterion.weight,
          position: criterion.position,
        }),
      ),
    );

    return created;
  });
}
