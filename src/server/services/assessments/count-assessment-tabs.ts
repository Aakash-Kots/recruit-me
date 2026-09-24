import { count, eq } from "drizzle-orm";
import type { AssessmentTabCounts } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentBrief } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountAssessmentTabsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** How many assessments a workspace has issued and how many briefs it has written. */
export async function countAssessmentTabs({
  organizationId,
  actorUserId,
  database = dbRead,
}: CountAssessmentTabsInput): Promise<AssessmentTabCounts> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [[issued], [briefs]] = await Promise.all([
    database
      .select({ total: count() })
      .from(assessment)
      .where(eq(assessment.organizationId, organizationId)),
    database
      .select({ total: count() })
      .from(assessmentBrief)
      .where(eq(assessmentBrief.organizationId, organizationId)),
  ]);

  return {
    issuedCount: issued?.total ?? 0,
    briefCount: briefs?.total ?? 0,
  };
}
