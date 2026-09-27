import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import {
  listCriteriaAtVersion,
  lockBriefForOrganization,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateBriefEvalsServiceInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  enabledEvals: AssessmentEval[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The version is untouched on purpose: issue pins the evals onto each assessment,
// so a toggle only changes what the next issue carries.
/** Choose which platform evals a brief's future assessments are judged by. */
export async function updateBriefEvals({
  organizationId,
  actorUserId,
  briefId,
  enabledEvals,
  database = db,
}: UpdateBriefEvalsServiceInput): Promise<AssessmentBriefSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const locked = await lockBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!locked) throw new BriefNotFoundError();

    const [updated] = await transaction
      .update(assessmentBrief)
      .set({ enabledEvals: toAssessmentEvals(enabledEvals) })
      .where(eq(assessmentBrief.id, briefId))
      .returning();
    if (!updated) throw new BriefNotFoundError();

    const criteria = await listCriteriaAtVersion({
      briefId,
      briefVersion: updated.version,
      database: transaction,
    });

    return toAssessmentBriefSummary({
      row: updated,
      criterionCount: criteria.length,
    });
  });
}
