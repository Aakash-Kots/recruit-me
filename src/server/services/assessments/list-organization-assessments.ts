import { and, desc, eq, gte, notExists } from "drizzle-orm";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentHumanReview } from "@/server/db/schema";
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
  /** Narrow to the assessments sent from one brief. */
  briefId?: string;
  /** Narrow to the assessments with any activity at or after this instant. */
  updatedSince?: Date;
  /** When true, narrow to submitted work that no reviewer has scored yet. */
  needsHumanReview?: boolean;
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
  briefId,
  updatedSince,
  needsHumanReview = false,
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
        briefId === undefined ? undefined : eq(assessment.briefId, briefId),
        updatedSince === undefined
          ? undefined
          : gte(assessment.updatedAt, updatedSince),
        needsHumanReview
          ? and(
              eq(assessment.status, AssessmentStatus.Submitted),
              notExists(
                database
                  .select({ id: assessmentHumanReview.id })
                  .from(assessmentHumanReview)
                  .where(eq(assessmentHumanReview.assessmentId, assessment.id)),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  return readAssessmentSummaries({ rows, database });
}
