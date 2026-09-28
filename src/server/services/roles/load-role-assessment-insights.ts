import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { BRIEF_COHORT_TABLE_ROW_LIMIT } from "@/lib/constants/assessment-evals";
import { BriefCohortSegment } from "@/lib/enums/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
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
import { readLatestEvalRunsByAssessmentId } from "@/server/services/assessment-evals/helpers";
import {
  readAssessmentCollectionReason,
  readAssessmentSummaries,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleAssessmentForOrganization,
  findRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleAssessmentInsightsInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  /** Null for every version; a version it was never issued at reads as null. */
  roleAssessmentVersion: number | null;
  /** The instant lapsed invitations are judged at. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Member-level, like the assessment pages: reading how one performs is not
// editing it. Run counts are grouped in SQL per eval, never summed across evals.
/** A role assessment's cohort for one version or all of them: outcomes, time, eval spreads and the list. */
export async function loadRoleAssessmentInsights({
  organizationId,
  actorUserId,
  roleAssessmentId,
  roleAssessmentVersion,
  now,
  database = dbRead,
}: LoadRoleAssessmentInsightsInput): Promise<BriefCohortInsights> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  const roleAssessmentRow = await findRoleAssessmentForOrganization({
    organizationId,
    roleAssessmentId,
    database,
  });
  if (roleAssessmentRow === null) throw new RoleAssessmentNotFoundError();
  const roleRow = await findRoleForOrganization({
    organizationId,
    roleId: roleAssessmentRow.roleId,
    database,
  });

  const cohortRows = await database
    .select()
    .from(assessment)
    .where(
      and(
        eq(assessment.organizationId, organizationId),
        eq(assessment.roleAssessmentId, roleAssessmentId),
      ),
    )
    .orderBy(desc(assessment.updatedAt));

  const versions: BriefVersionOption[] = [
    ...Map.groupBy(cohortRows, (row) => row.roleAssessmentVersion),
  ]
    .map(([version, rows]) => ({ version, assessmentCount: rows.length }))
    .toSorted((left, right) => left.version - right.version);
  const version = versions.some(
    (option) => option.version === roleAssessmentVersion,
  )
    ? roleAssessmentVersion
    : null;
  const rows =
    version === null
      ? cohortRows
      : cohortRows.filter((row) => row.roleAssessmentVersion === version);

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
          eq(assessment.roleAssessmentId, roleAssessmentId),
          version === null
            ? undefined
            : eq(assessment.roleAssessmentVersion, version),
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
    roleAssessment: toRoleAssessmentSummary(roleAssessmentRow),
    roleName: roleRow?.name ?? "",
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
