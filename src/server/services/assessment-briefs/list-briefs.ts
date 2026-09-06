import { and, count, desc, eq } from "drizzle-orm";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, assessmentRubricCriterion } from "@/server/db/schema";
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

/** Every brief in a workspace, newest first, with the counts the list shows. */
export async function listBriefs({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListBriefsInput): Promise<AssessmentBriefSummary[]> {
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

  return rows.map((row) =>
    toAssessmentBriefSummary({
      row,
      criterionCount: criterionCountByBrief.get(row.id) ?? 0,
    }),
  );
}
