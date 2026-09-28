import { and, count, eq } from "drizzle-orm";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountRoleAssessmentAttemptsInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** How many attempts a workspace has sent of one role assessment, across every version. */
export async function countRoleAssessmentAttempts({
  organizationId,
  actorUserId,
  roleAssessmentId,
  database = dbRead,
}: CountRoleAssessmentAttemptsInput): Promise<number> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [row] = await database
    .select({ sentCount: count() })
    .from(assessment)
    .where(
      and(
        eq(assessment.organizationId, organizationId),
        eq(assessment.roleAssessmentId, roleAssessmentId),
      ),
    );

  return row?.sentCount ?? 0;
}
