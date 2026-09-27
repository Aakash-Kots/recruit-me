import { and, eq } from "drizzle-orm";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import type { AssessmentBrief } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindBriefForOrganizationInput = {
  organizationId: string;
  briefId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Scoped by organization rather than by id alone, so a brief id guessed from
// another workspace reads as missing rather than as forbidden.
/** One brief of a workspace, or null when the workspace has no such row. */
export async function findBriefForOrganization({
  organizationId,
  briefId,
  database,
}: FindBriefForOrganizationInput): Promise<AssessmentBrief | null> {
  const [row] = await database
    .select()
    .from(assessmentBrief)
    .where(
      and(
        eq(assessmentBrief.id, briefId),
        eq(assessmentBrief.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

// The first statement of every write transaction. Two managers saving an issued
// brief at once would otherwise both compute the same next version rather than
// queueing.
/** One brief of a workspace, locked until the transaction ends. */
export async function lockBriefForOrganization({
  organizationId,
  briefId,
  database,
}: FindBriefForOrganizationInput): Promise<AssessmentBrief | null> {
  const [row] = await database
    .select()
    .from(assessmentBrief)
    .where(
      and(
        eq(assessmentBrief.id, briefId),
        eq(assessmentBrief.organizationId, organizationId),
      ),
    )
    .limit(1)
    .for("update");

  return row ?? null;
}

/** Flatten a brief row into the shape pages render. */
export function toAssessmentBriefSummary(
  row: AssessmentBrief,
): AssessmentBriefSummary {
  return {
    id: row.id,
    title: row.title,
    status: toAssessmentBriefStatus(row.status),
    expectedHours: row.expectedHours,
    deadlineDays: row.deadlineDays,
    stackTags: row.stackTags,
    templateRepositoryFullName: row.templateRepositoryFullName,
    environment: toAssessmentEnvironment(row.environment),
    format: toAssessmentFormat(row.format),
    timeLimitMinutes: row.timeLimitMinutes,
    startWindowHours: row.startWindowHours,
    enabledEvals: toAssessmentEvals(row.enabledEvals),
    version: row.version,
    firstIssuedAt: row.firstIssuedAt,
    updatedAt: row.updatedAt,
  };
}
