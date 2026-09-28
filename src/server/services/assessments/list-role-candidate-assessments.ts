import { and, desc, eq } from "drizzle-orm";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRoleCandidateAssessmentsInput = {
  organizationId: string;
  actorUserId: string;
  roleCandidateId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped by both organization and role candidate: the role candidate page shows only the assessments
// issued to that one role candidate, and the organization scope keeps a guessed role candidate id
// from another workspace reading as empty.
/** The assessments issued to one role candidate, newest first, for the role candidate page. */
export async function listRoleCandidateAssessments({
  organizationId,
  actorUserId,
  roleCandidateId,
  database = dbRead,
}: ListRoleCandidateAssessmentsInput): Promise<AssessmentSummary[]> {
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
        eq(assessment.roleCandidateId, roleCandidateId),
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  return readAssessmentSummaries({ rows, database });
}
