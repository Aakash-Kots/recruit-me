import { and, desc, eq, gte } from "drizzle-orm";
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
  /** Narrow to the attempts at one role assessment. */
  roleAssessmentId?: string;
  /** Narrow to the assessments with any activity at or after this instant. */
  updatedSince?: Date;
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
  roleAssessmentId,
  updatedSince,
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
      and(
        eq(assessment.organizationId, organizationId),
        status === undefined ? undefined : eq(assessment.status, status),
        roleAssessmentId === undefined
          ? undefined
          : eq(assessment.roleAssessmentId, roleAssessmentId),
        updatedSince === undefined
          ? undefined
          : gte(assessment.updatedAt, updatedSince),
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  return readAssessmentSummaries({ rows, database });
}
