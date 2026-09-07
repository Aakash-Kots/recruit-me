import { desc, eq } from "drizzle-orm";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  candidateProfile,
  organization,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCandidateAssessmentsInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped through the candidate's own profile, so this reads only assessments
// that belong to them. Nothing from the workspace side — lead, stage, notes,
// score — is selected here.
/** Every assessment a candidate has, newest invitation first. */
export async function listCandidateAssessments({
  userId,
  database = dbRead,
}: ListCandidateAssessmentsInput): Promise<AssessmentCandidateSummary[]> {
  const now = new Date();

  const rows = await database
    .select({
      id: assessment.id,
      status: assessment.status,
      dueAt: assessment.dueAt,
      invitedAt: assessment.invitedAt,
      workspaceName: organization.name,
      briefTitle: assessmentBrief.title,
    })
    .from(assessment)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .innerJoin(organization, eq(organization.id, assessment.organizationId))
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, assessment.briefId))
    .where(eq(candidateProfile.userId, userId))
    .orderBy(desc(assessment.invitedAt));

  return rows.map((row) => {
    const status = toAssessmentStatus(row.status);
    return {
      id: row.id,
      status,
      workspaceName: row.workspaceName,
      briefTitle: row.briefTitle,
      dueAt: row.dueAt,
      isOverdue: isAssessmentOverdue({ status, dueAt: row.dueAt, now }),
      invitedAt: row.invitedAt,
    };
  });
}
