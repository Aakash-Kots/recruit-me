import { and, desc, eq } from "drizzle-orm";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListOrganizationAssessmentsInput = {
  organizationId: string;
  actorUserId: string;
  /** Narrow to one status, or omit for every assessment in the workspace. */
  status?: AssessmentStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every assessment in a workspace, newest activity first. */
export async function listOrganizationAssessments({
  organizationId,
  actorUserId,
  status,
  database = dbRead,
}: ListOrganizationAssessmentsInput): Promise<AssessmentSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(assessment)
    .where(
      status === undefined
        ? eq(assessment.organizationId, organizationId)
        : and(
            eq(assessment.organizationId, organizationId),
            eq(assessment.status, status),
          ),
    )
    .orderBy(desc(assessment.updatedAt));

  return readAssessmentSummaries({ rows, database });
}
