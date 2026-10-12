import { and, desc, eq, inArray } from "drizzle-orm";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { isEvalPromptStale } from "@/lib/helpers/assessment-evals/is-eval-prompt-stale";
import { isEvalUpstreamChanged } from "@/lib/helpers/assessment-evals/is-eval-upstream-changed";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type { EvalChainRun } from "@/lib/types/assessment-evals";
import type { CaptureMetricValues } from "@/lib/types/capture-query";
import type {
  CohortCandidateInput,
  CohortCodeResult,
  CohortCriterionVerdict,
  CohortSteeringResult,
} from "@/lib/types/ranking";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import { loadRecordMetricsByRecordId } from "@/server/services/capture-query/load-record-metrics";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleAssessmentCohortInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  database?: DbOrTransaction;
};

type ReadLatestAttemptsInput = {
  organizationId: string;
  roleAssessmentId: string;
  database: DbOrTransaction;
};

type ReadHeadRunsInput = {
  assessmentIds: readonly string[];
  database: DbOrTransaction;
};

type CollectedAttemptRow = Awaited<
  ReturnType<typeof readLatestAttempts>
>[number];

type HeadRunRow = Awaited<ReturnType<typeof readHeadRuns>>[number];

type ToCohortCandidateInput = {
  attempt: CollectedAttemptRow & { submittedAt: Date };
  runs: readonly HeadRunRow[];
  metricsByRecordId: ReadonlyMap<string, CaptureMetricValues>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Latest by issue time, the same rule as the role grid, so a candidate re-sent
// the assessment is judged on the attempt the grid shows.
/** Each role candidate's latest attempt at the role assessment. */
function readLatestAttempts({
  organizationId,
  roleAssessmentId,
  database,
}: ReadLatestAttemptsInput) {
  return database
    .selectDistinctOn([assessment.roleCandidateId], {
      id: assessment.id,
      roleCandidateId: assessment.roleCandidateId,
      evals: assessment.evals,
      format: assessment.format,
      timeLimitMinutes: assessment.timeLimitMinutes,
      startedAt: assessment.startedAt,
      submittedAt: assessment.submittedAt,
      collectionReason: assessment.collectionReason,
      aiKeyProviders: assessment.aiKeyProviders,
      aiSpentNanoUsd: assessment.aiSpentNanoUsd,
      successCriteria: assessment.successCriteria,
    })
    .from(assessment)
    .where(
      and(
        eq(assessment.organizationId, organizationId),
        eq(assessment.roleAssessmentId, roleAssessmentId),
      ),
    )
    .orderBy(assessment.roleCandidateId, desc(assessment.invitedAt));
}

// Joined on the collected head, so a run left over from an earlier head never
// stands in for the submission.
/** Every eval run on the attempts' submitted heads, with the stored results ranking reads. */
function readHeadRuns({ assessmentIds, database }: ReadHeadRunsInput) {
  return database
    .select({
      id: assessmentEvalRun.id,
      assessmentId: assessmentEvalRun.assessmentId,
      eval: assessmentEvalRun.eval,
      status: assessmentEvalRun.status,
      attempt: assessmentEvalRun.attempt,
      level: assessmentEvalRun.level,
      dimensions: assessmentEvalRun.dimensions,
      issues: assessmentEvalRun.issues,
      criteria: assessmentEvalRun.criteria,
      coverage: assessmentEvalRun.coverage,
      upstreamAttempts: assessmentEvalRun.upstreamAttempts,
      sessionRecordId: assessmentEvalRun.sessionRecordId,
      promptVersion: assessmentEvalRun.promptVersion,
      narrativePromptVersion: assessmentEvalRun.narrativePromptVersion,
      recordingPromptVersion: assessmentEvalRun.recordingPromptVersion,
      codeTaskType: assessmentEvalRun.codeTaskType,
      profileVersion: assessmentEvalRun.profileVersion,
    })
    .from(assessmentEvalRun)
    .innerJoin(
      assessment,
      and(
        eq(assessment.id, assessmentEvalRun.assessmentId),
        eq(assessment.submissionHeadSha, assessmentEvalRun.headSha),
      ),
    )
    .where(inArray(assessmentEvalRun.assessmentId, [...assessmentIds]));
}

/** A completed run of one eval on the head, or undefined. */
function findCompletedRun(
  runs: readonly HeadRunRow[],
  entry: AssessmentEval,
): HeadRunRow | undefined {
  return runs.find(
    (run) =>
      toAssessmentEval(run.eval) === entry &&
      toAssessmentEvalRunStatus(run.status) ===
        AssessmentEvalRunStatus.Completed,
  );
}

/** A completed Code run as its level and issue severities, or null without a level. */
function toCodeResult(run: HeadRunRow | undefined): CohortCodeResult | null {
  if (run === undefined || run.level === null) return null;
  return {
    level: run.level,
    issueSeverities: run.issues?.map((issue) => issue.severity) ?? null,
  };
}

/** A completed Steering run as its dimension rates, or null without a level. */
function toSteeringResult(
  run: HeadRunRow | undefined,
): CohortSteeringResult | null {
  if (run === undefined || run.level === null) return null;
  return {
    dimensions: (run.dimensions ?? []).map((dimension) => ({
      key: dimension.key,
      level: dimension.level,
      weightedScore: dimension.rate?.weightedScore ?? null,
      counted: dimension.rate?.counted ?? 0,
      unknown: dimension.rate?.unknown ?? 0,
    })),
    isCostCapReached: run.coverage?.isCostCapReached ?? false,
  };
}

/** One collected attempt's ranking inputs from its head runs and frozen metrics. */
function toCohortCandidate({
  attempt,
  runs,
  metricsByRecordId,
}: ToCohortCandidateInput): CohortCandidateInput {
  const headRuns: EvalChainRun[] = runs.map((run) => ({
    runId: run.id,
    eval: toAssessmentEval(run.eval),
    status: toAssessmentEvalRunStatus(run.status),
    attempt: run.attempt,
  }));
  const codeRun = findCompletedRun(runs, AssessmentEval.Code);
  const steeringRun = findCompletedRun(runs, AssessmentEval.Steering);
  const criterionTextById = new Map(
    (attempt.successCriteria ?? []).map((criterion) => [
      criterion.id,
      criterion.text,
    ]),
  );
  const criterionVerdicts = (codeRun?.criteria ?? []).flatMap(
    (entry): CohortCriterionVerdict[] => {
      const text = criterionTextById.get(entry.id);
      return text === undefined ? [] : [{ text, verdict: entry.verdict }];
    },
  );

  return {
    assessmentId: attempt.id,
    roleCandidateId: attempt.roleCandidateId,
    pinnedEvals: toAssessmentEvals(attempt.evals),
    runs: runs.map((run) => {
      const entry = toAssessmentEval(run.eval);
      return {
        eval: entry,
        status: toAssessmentEvalRunStatus(run.status),
        isPromptStale: isEvalPromptStale({
          eval: entry,
          promptVersion: run.promptVersion,
          narrativePromptVersion: run.narrativePromptVersion,
          recordingPromptVersion: run.recordingPromptVersion,
          codeTaskType: toCodeTaskType(run.codeTaskType),
          profileVersion: run.profileVersion,
        }),
        isUpstreamChanged: isEvalUpstreamChanged({
          eval: entry,
          upstreamAttempts: run.upstreamAttempts,
          headRuns,
        }),
      };
    }),
    code: toCodeResult(codeRun),
    steering: toSteeringResult(steeringRun),
    efficiency: {
      format: toAssessmentFormat(attempt.format),
      timeLimitMinutes: attempt.timeLimitMinutes,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      collectionReason: toAssessmentCollectionReason(attempt.collectionReason),
      aiKeyProviders: toAiKeyProviders(attempt.aiKeyProviders),
      aiSpentNanoUsd: attempt.aiSpentNanoUsd,
      metrics:
        metricsByRecordId.get(steeringRun?.sessionRecordId ?? "") ?? null,
    },
    criterionVerdicts,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Efficiency reads the session record Steering graded, never live rows, so a
// late hook can't move a ranked candidate.
/** Each role candidate's collected latest attempt at a role assessment, as ranking inputs. */
export async function loadRoleAssessmentCohort({
  organizationId,
  actorUserId,
  roleAssessmentId,
  database = dbRead,
}: LoadRoleAssessmentCohortInput): Promise<CohortCandidateInput[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const latest = await readLatestAttempts({
    organizationId,
    roleAssessmentId,
    database,
  });
  const collected = latest.flatMap((attempt) =>
    attempt.submittedAt === null
      ? []
      : [{ ...attempt, submittedAt: attempt.submittedAt }],
  );
  if (collected.length === 0) return [];

  const runs = await readHeadRuns({
    assessmentIds: collected.map((attempt) => attempt.id),
    database,
  });
  const metricsByRecordId = await loadRecordMetricsByRecordId({
    sessionRecordIds: runs.flatMap((run) =>
      toAssessmentEval(run.eval) === AssessmentEval.Steering &&
      run.sessionRecordId !== null
        ? [run.sessionRecordId]
        : [],
    ),
    database,
  });
  const runsByAssessmentId = Map.groupBy(runs, (run) => run.assessmentId);

  return collected.map((attempt) =>
    toCohortCandidate({
      attempt,
      runs: runsByAssessmentId.get(attempt.id) ?? [],
      metricsByRecordId,
    }),
  );
}
