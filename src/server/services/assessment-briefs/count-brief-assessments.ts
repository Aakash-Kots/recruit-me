import { and, count, eq } from "drizzle-orm";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountBriefAssessmentsInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** How many assessments a workspace has sent from one brief, across every version. */
export async function countBriefAssessments({
  organizationId,
  actorUserId,
  briefId,
  database = dbRead,
}: CountBriefAssessmentsInput): Promise<number> {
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
        eq(assessment.briefId, briefId),
      ),
    );

  return row?.sentCount ?? 0;
}
