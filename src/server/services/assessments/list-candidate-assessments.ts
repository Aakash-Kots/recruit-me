import { desc, eq } from "drizzle-orm";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  roleAssessment,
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
// that belong to them. Nothing from the workspace side — role candidate, stage, notes,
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
      kind: assessment.kind,
      environment: assessment.environment,
      format: assessment.format,
      timeLimitMinutes: assessment.timeLimitMinutes,
      dueAt: assessment.dueAt,
      startBy: assessment.startBy,
      invitedAt: assessment.invitedAt,
      workspaceName: organization.name,
      briefTitle: roleAssessment.title,
    })
    .from(assessment)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .innerJoin(organization, eq(organization.id, assessment.organizationId))
    .innerJoin(roleAssessment, eq(roleAssessment.id, assessment.roleAssessmentId))
    .where(eq(candidateProfile.userId, userId))
    .orderBy(desc(assessment.invitedAt));

  return rows.map((row) => {
    const status = toAssessmentStatus(row.status);
    const format = toAssessmentFormat(row.format);
    return {
      id: row.id,
      status,
      workspaceName: row.workspaceName,
      briefTitle: row.briefTitle,
      kind: toAssessmentKindFields(row).kind,
      format,
      timeLimitMinutes: row.timeLimitMinutes,
      dueAt: row.dueAt,
      startBy: row.startBy,
      // DeadlinePassed never reads the invitation, so it is not joined in.
      isOverdue: isAssessmentOverdue({
        format,
        clock: resolveAssessmentClock({
          assessment: { status, dueAt: row.dueAt, startBy: row.startBy },
          invitation: null,
          now,
        }),
      }),
      invitedAt: row.invitedAt,
    };
  });
}
