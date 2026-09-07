import { and, desc, eq } from "drizzle-orm";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListLeadAssessmentsInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped by both organization and lead: the lead page shows only the assessments
// issued to that one lead, and the organization scope keeps a guessed lead id
// from another workspace reading as empty.
/** The assessments issued to one lead, newest first, for the lead page. */
export async function listLeadAssessments({
  organizationId,
  actorUserId,
  leadId,
  database = dbRead,
}: ListLeadAssessmentsInput): Promise<AssessmentSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(assessment)
    .where(
      and(
        eq(assessment.organizationId, organizationId),
        eq(assessment.leadId, leadId),
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  return readAssessmentSummaries({ rows, database });
}
