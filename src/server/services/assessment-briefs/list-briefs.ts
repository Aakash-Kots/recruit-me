import { and, count, desc, eq, notInArray, sql } from "drizzle-orm";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import type { AssessmentBriefListItem } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  assessmentRubricCriterion,
} from "@/server/db/schema";
import { toAssessmentBriefSummary } from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBriefsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every brief in a workspace, newest first, with its rubric size and how often it has been sent. */
export async function listBriefs({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListBriefsInput): Promise<AssessmentBriefListItem[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(assessmentBrief)
    .where(eq(assessmentBrief.organizationId, organizationId))
    .orderBy(desc(assessmentBrief.createdAt));
  if (rows.length === 0) return [];

  // Joined on the version as well as the id, because superseded generations of
  // a rubric stay in the table and would otherwise be counted too.
  const criterionCounts = await database
    .select({ briefId: assessmentRubricCriterion.briefId, total: count() })
    .from(assessmentRubricCriterion)
    .innerJoin(
      assessmentBrief,
      and(
        eq(assessmentBrief.id, assessmentRubricCriterion.briefId),
        eq(assessmentBrief.version, assessmentRubricCriterion.briefVersion),
      ),
    )
    .where(eq(assessmentBrief.organizationId, organizationId))
    .groupBy(assessmentRubricCriterion.briefId);

  const criterionCountByBrief = new Map(
    criterionCounts.map((row) => [row.briefId, row.total]),
  );

  const issueCounts = await database
    .select({
      briefId: assessment.briefId,
      issued: count(),
      live: sql<number>`count(*) filter (where ${notInArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES])})::int`,
    })
    .from(assessment)
    .where(eq(assessment.organizationId, organizationId))
    .groupBy(assessment.briefId);

  const issueCountsByBrief = new Map(
    issueCounts.map((row) => [row.briefId, row] as const),
  );

  return rows.map((row) => {
    const issueCount = issueCountsByBrief.get(row.id);
    return {
      ...toAssessmentBriefSummary({
        row,
        criterionCount: criterionCountByBrief.get(row.id) ?? 0,
      }),
      issuedCount: issueCount?.issued ?? 0,
      liveCount: issueCount?.live ?? 0,
    };
  });
}
