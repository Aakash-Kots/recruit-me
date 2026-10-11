import { and, eq, ne } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type { RankingWeightPreset } from "@/lib/enums/ranking";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { toRoleAssessmentSummary } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetRoleAssessmentRankingPresetServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  rankingWeightPreset: RankingWeightPreset;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The version is untouched on purpose: the preset only weighs results on the
// Candidates tab, and nothing a candidate was sent depends on it.
/** Change how a live role assessment's cohort is weighed when it is ranked. */
export async function setRoleAssessmentRankingPreset({
  organizationId,
  actorUserId,
  roleAssessmentId,
  rankingWeightPreset,
  database = db,
}: SetRoleAssessmentRankingPresetServiceInput): Promise<RoleAssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [updated] = await database
    .update(roleAssessment)
    .set({ rankingWeightPreset })
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
        ne(roleAssessment.status, RoleAssessmentStatus.Archived),
      ),
    )
    .returning();
  if (!updated) throw new RoleAssessmentNotFoundError();
  return toRoleAssessmentSummary(updated);
}
