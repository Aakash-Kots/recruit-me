import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { BRIEF_COHORT_TABLE_ROW_LIMIT } from "@/lib/constants/assessment-evals";
import { BriefCohortSegment } from "@/lib/enums/assessments";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { bucketEvalDistributions } from "@/lib/helpers/assessment-evals/bucket-eval-distributions";
import { listVisibleAssessmentEvals } from "@/lib/helpers/assessment-evals/list-visible-assessment-evals";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toEvalCellSummaries } from "@/lib/helpers/assessment-evals/to-eval-cell-summaries";
import { bucketCohortFunnel } from "@/lib/helpers/assessments/bucket-cohort-funnel";
import { summarizeCohortTime } from "@/lib/helpers/assessments/summarize-cohort-time";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type {
  BriefCohortInsights,
  BriefVersionOption,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import {
  findBriefForOrganization,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { readLatestEvalRunsByAssessmentId } from "@/server/services/assessment-evals/helpers";
import {
  readAssessmentCollectionReason,
  readAssessmentSummaries,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBriefCohortInsightsInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  /** Null for every version; a version the brief was never issued at reads as null. */
  briefVersion: number | null;
  /** The instant lapsed invitations are judged at. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Member-level, like the assessment pages: reading how a brief performs is not
// editing it. Run counts are grouped in SQL per eval, never summed across evals.
/** A brief's cohort for one version or all of them: outcomes, time, eval spreads and the list. */
export async function loadBriefCohortInsights({
  organizationId,
  actorUserId,
  briefId,
  briefVersion,
  now,
  database = dbRead,
}: LoadBriefCohortInsightsInput): Promise<BriefCohortInsights> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  const briefRow = await findBriefForOrganization({
    organizationId,
    briefId,
    database,
  });
  if (briefRow === null) throw new BriefNotFoundError();

  const briefRows = await database
    .select()
    .from(assessment)
    .where(
      and(
        eq(assessment.organizationId, organizationId),
        eq(assessment.briefId, briefId),
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  const versions: BriefVersionOption[] = [
    ...Map.groupBy(briefRows, (row) => row.briefVersion),
  ]
    .map(([version, rows]) => ({ version, assessmentCount: rows.length }))
    .toSorted((left, right) => left.version - right.version);
  const version = versions.some((option) => option.version === briefVersion)
    ? briefVersion
    : null;
  const rows =
    version === null
      ? briefRows
      : briefRows.filter((row) => row.briefVersion === version);

  const collectedRows = rows.filter((row) => row.submittedAt !== null);
  const visibleByAssessmentId = new Map(
    collectedRows.map((row) => [
      row.id,
      listVisibleAssessmentEvals(toAssessmentEvals(row.evals)),
    ]),
  );
  const visibleCounts = new Map(
    [
      ...Map.groupBy(
        [...visibleByAssessmentId.values()].flat(),
        (assessmentEval) => assessmentEval,
      ),
    ].map(([assessmentEval, entries]) => [assessmentEval, entries.length]),
  );

  const [summaries, runCountRows] = await Promise.all([
    readAssessmentSummaries({ rows, database }),
    database
      .select({
        eval: assessmentEvalRun.eval,
        status: assessmentEvalRun.status,
        level: assessmentEvalRun.level,
        count: count(),
      })
      .from(assessmentEvalRun)
      .innerJoin(
        assessment,
        and(
          eq(assessment.id, assessmentEvalRun.assessmentId),
          eq(assessment.submissionHeadSha, assessmentEvalRun.headSha),
        ),
      )
      .where(
        and(
          eq(assessment.organizationId, organizationId),
          eq(assessment.briefId, briefId),
          version === null ? undefined : eq(assessment.briefVersion, version),
          isNotNull(assessment.submittedAt),
        ),
      )
      .groupBy(
        assessmentEvalRun.eval,
        assessmentEvalRun.status,
        assessmentEvalRun.level,
      ),
  ]);

  const funnel = bucketCohortFunnel({ assessments: summaries, now });
  const distributions = bucketEvalDistributions({
    collectedCount: collectedRows.length,
    visibleCounts,
    runCounts: runCountRows.map((row) => ({
      eval: toAssessmentEval(row.eval),
      status: toAssessmentEvalRunStatus(row.status),
      level: row.level,
      count: row.count,
    })),
  });

  const tableAssessments = funnel.segments[BriefCohortSegment.Collected]
    .toSorted(
      (left, right) =>
        (right.milestones.submittedAt?.getTime() ?? 0) -
        (left.milestones.submittedAt?.getTime() ?? 0),
    )
    .slice(0, BRIEF_COHORT_TABLE_ROW_LIMIT);
  const runsByAssessmentId = await readLatestEvalRunsByAssessmentId({
    assessmentIds: tableAssessments.map((summary) => summary.id),
    database,
  });
  const columns = distributions.panels.map((panel) => panel.eval);

  return {
    brief: toAssessmentBriefSummary(briefRow),
    versions,
    version,
    outcomeCounts: funnel.counts,
    time: summarizeCohortTime(
      collectedRows.flatMap((row) =>
        row.submittedAt === null
          ? []
          : [
              {
                format: toAssessmentFormat(row.format),
                timeLimitMinutes: row.timeLimitMinutes,
                collectionReason: readAssessmentCollectionReason(row),
                acceptedAt: row.acceptedAt,
                startedAt: row.startedAt,
                submittedAt: row.submittedAt,
              },
            ],
      ),
    ),
    distributions,
    collectedRows: tableAssessments.map((summary) => ({
      assessment: summary,
      cells: toEvalCellSummaries({
        columns,
        visible: visibleByAssessmentId.get(summary.id) ?? [],
        runs: runsByAssessmentId.get(summary.id) ?? [],
      }),
    })),
    inProgress: funnel.segments[BriefCohortSegment.InProgress],
    didNotFinish: funnel.segments[BriefCohortSegment.DidNotFinish],
  };
}
