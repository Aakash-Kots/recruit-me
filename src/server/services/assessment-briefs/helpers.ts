import { and, eq } from "drizzle-orm";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { normalizeRubricWeights } from "@/lib/helpers/assessments/normalize-rubric-weights";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type {
  AssessmentBriefSummary,
  RubricCriterionView,
} from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, assessmentRubricCriterion } from "@/server/db/schema";
import type { AssessmentBrief } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindBriefForOrganizationInput = {
  organizationId: string;
  briefId: string;
  database: DbOrTransaction;
};

type ListCriteriaAtVersionInput = {
  briefId: string;
  briefVersion: number;
  database: DbOrTransaction;
};

type CopyCriteriaForwardInput = {
  briefId: string;
  fromVersion: number;
  toVersion: number;
  transaction: DbOrTransaction;
};

type ToAssessmentBriefSummaryInput = {
  row: AssessmentBrief;
  criterionCount: number;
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
// brief at once would otherwise both compute the same next version and collide
// on the criterion index rather than queueing.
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

/** One generation of a brief's rubric, in the order the editor renders it. */
export async function listCriteriaAtVersion({
  briefId,
  briefVersion,
  database,
}: ListCriteriaAtVersionInput): Promise<RubricCriterionView[]> {
  const rows = await database
    .select({
      id: assessmentRubricCriterion.id,
      title: assessmentRubricCriterion.title,
      description: assessmentRubricCriterion.description,
      weight: assessmentRubricCriterion.weight,
      position: assessmentRubricCriterion.position,
    })
    .from(assessmentRubricCriterion)
    .where(
      and(
        eq(assessmentRubricCriterion.briefId, briefId),
        eq(assessmentRubricCriterion.briefVersion, briefVersion),
      ),
    )
    .orderBy(assessmentRubricCriterion.position);

  return normalizeRubricWeights(rows);
}

// Ids are deliberately left to the column default rather than copied: a score
// recorded in 07 points at a criterion id, and that row must keep meaning what
// it meant when the score was written.
/** Reappear one generation of a rubric under a new version, with fresh ids. */
export async function copyCriteriaForward({
  briefId,
  fromVersion,
  toVersion,
  transaction,
}: CopyCriteriaForwardInput): Promise<void> {
  const rows = await listCriteriaAtVersion({
    briefId,
    briefVersion: fromVersion,
    database: transaction,
  });
  if (rows.length === 0) return;

  await transaction.insert(assessmentRubricCriterion).values(
    rows.map((row) => ({
      briefId,
      briefVersion: toVersion,
      title: row.title,
      description: row.description,
      weight: row.weight,
      position: row.position,
    })),
  );
}

// Contiguous rather than spaced, because a rubric is always submitted whole and
// a position is never nudged between two others.
/** Stamp each criterion with its position, counting from one. */
export function repositionRubricCriteria<T extends object>(
  criteria: T[],
): (T & { position: number })[] {
  return criteria.map((criterion, index) => ({
    ...criterion,
    position: index + 1,
  }));
}

/** Flatten a brief row plus its rubric size into the shape pages render. */
export function toAssessmentBriefSummary({
  row,
  criterionCount,
}: ToAssessmentBriefSummaryInput): AssessmentBriefSummary {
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
    criterionCount,
    firstIssuedAt: row.firstIssuedAt,
    updatedAt: row.updatedAt,
  };
}
