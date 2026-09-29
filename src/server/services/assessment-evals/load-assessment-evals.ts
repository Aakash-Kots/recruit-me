import { and, count, eq } from "drizzle-orm";
import { ASSESSMENT_COLLECTED_STATUSES } from "@/lib/constants/assessments";
import {
  AiCollaborationDigestScope,
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { listAssessmentEvalTiles } from "@/lib/helpers/assessment-evals/list-assessment-eval-tiles";
import { listVisibleAssessmentEvals } from "@/lib/helpers/assessment-evals/list-visible-assessment-evals";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toAssessmentEvalRunView } from "@/lib/helpers/assessment-evals/to-assessment-eval-run-view";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { summarizeObservedWorkflow } from "@/lib/helpers/recording-observations/summarize-observed-workflow";
import type {
  AssessmentEvalBoard,
  ObservedWorkflowRunDetail,
  StoredEvalRunRecord,
} from "@/lib/types/assessment-evals";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAiCollaborationDigest,
  assessmentEvalRun,
} from "@/server/db/schema";
import {
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { resolveAssessmentEvidence } from "@/server/services/assessment-activity/resolve-assessment-evidence";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { loadStoredRecordingObservations } from "@/server/services/recording-observations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentEvalsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type CountJudgedSessionsInput = {
  run: StoredEvalRunRecord | undefined;
  database: DbOrTransaction;
};

type LoadObservedWorkflowDetailInput = {
  assessmentId: string;
  run: StoredEvalRunRecord | undefined;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Counted at the run's current attempt, so a re-run in flight never reports
// the sessions an earlier attempt digested.
/** How many sessions an AI-collaboration run has digested, or null for any other run. */
async function countJudgedSessions({
  run,
  database,
}: CountJudgedSessionsInput): Promise<number | null> {
  if (
    run === undefined ||
    (run.status !== AssessmentEvalRunStatus.Completed &&
      run.status !== AssessmentEvalRunStatus.Running)
  ) {
    return null;
  }
  const [row] = await database
    .select({ sessionCount: count() })
    .from(assessmentAiCollaborationDigest)
    .where(
      and(
        eq(assessmentAiCollaborationDigest.runId, run.id),
        eq(assessmentAiCollaborationDigest.attempt, run.attempt),
        eq(
          assessmentAiCollaborationDigest.scope,
          AiCollaborationDigestScope.Session,
        ),
      ),
    );
  return row?.sessionCount ?? 0;
}

// The run lists its windows in a step, never stored, so the counts here are the
// stored rows; the rates the sheet shows read decisions alone and are exact.
/** An observed-workflow run's timeline, readable observations and metrics, or null for any other run. */
async function loadObservedWorkflowDetail({
  assessmentId,
  run,
  database,
}: LoadObservedWorkflowDetailInput): Promise<ObservedWorkflowRunDetail | null> {
  if (
    run === undefined ||
    (run.status !== AssessmentEvalRunStatus.Completed &&
      run.status !== AssessmentEvalRunStatus.Running)
  ) {
    return null;
  }
  const [stored, coverage] = await Promise.all([
    loadStoredRecordingObservations({ assessmentId, runId: run.id, database }),
    findRecordingCoverageStamp({
      assessmentId,
      kind: AssessmentRecordingKind.WorkSession,
      database,
    }),
  ]);
  if (coverage === null) return null;

  return {
    metrics: summarizeObservedWorkflow({
      observations: stored.windows,
      listedWindowCount: stored.storedWindowCount,
      omittedWindowCount: 0,
      coverageRatio: coverage.coverageRatio,
    }),
    timeline: stored.timeline,
    observations: stored.windows,
    gaps: coverage.gaps,
    clockStartedAt: coverage.windowStartedAt,
    clockEndedAt: coverage.windowEndedAt,
    footageDeletedAt: coverage.footageDeletedAt,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every citation is resolved here in one pass, so the band and its sheets
// render without a lookup of their own.
/** The assessment's visible evals, each with its run on the submitted head, for the company. */
export async function loadAssessmentEvals({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadAssessmentEvalsInput): Promise<AssessmentEvalBoard> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (row === null) throw new AssessmentNotFoundError();

  const visible = listVisibleAssessmentEvals(toAssessmentEvals(row.evals));
  const headSha = row.submissionHeadSha;
  if (
    !ASSESSMENT_COLLECTED_STATUSES.includes(toAssessmentStatus(row.status)) ||
    headSha === null
  ) {
    return {
      headSha: null,
      evals: listAssessmentEvalTiles({ visible, runsByEval: new Map() }),
    };
  }

  const [runRows, repository] = await Promise.all([
    database
      .select()
      .from(assessmentEvalRun)
      .where(
        and(
          eq(assessmentEvalRun.assessmentId, assessmentId),
          eq(assessmentEvalRun.headSha, headSha),
        ),
      ),
    findAssessmentRepository({ assessmentId, database }),
  ]);
  const runs = runRows.map((run): StoredEvalRunRecord => ({
    ...run,
    eval: toAssessmentEval(run.eval),
    status: toAssessmentEvalRunStatus(run.status),
  }));

  const evidenceKeys = [
    ...new Set(
      runs.flatMap((run) =>
        [
          ...(run.dimensions ?? []),
          ...(run.strengths ?? []),
          ...(run.concerns ?? []),
        ]
          .flatMap((claim) => claim.citations)
          .flatMap((citation) =>
            typeof citation === "string" ? [citation] : [],
          ),
      ),
    ),
  ];
  const observedWorkflowRun = runs.find(
    (run) => run.eval === AssessmentEval.ObservedWorkflow,
  );
  const [resolutions, judgedSessionCount, observedWorkflow] = await Promise.all([
    resolveAssessmentEvidence({
      assessmentId,
      keys: evidenceKeys,
      recordingRunId: observedWorkflowRun?.id,
      database,
    }),
    countJudgedSessions({
      run: runs.find((run) => run.eval === AssessmentEval.AiCollaboration),
      database,
    }),
    loadObservedWorkflowDetail({ assessmentId, run: observedWorkflowRun, database }),
  ]);
  const resolutionsByKey = new Map(
    resolutions.map((resolution) => [resolution.key, resolution]),
  );

  const runsByEval = new Map(
    runs.map((run) => [
      run.eval,
      toAssessmentEvalRunView({
        run,
        headSha,
        repositoryHtmlUrl: repository?.htmlUrl ?? null,
        resolutions: resolutionsByKey,
        judgedSessionCount:
          run.eval === AssessmentEval.AiCollaboration
            ? judgedSessionCount
            : null,
        observedWorkflow:
          run.eval === AssessmentEval.ObservedWorkflow ? observedWorkflow : null,
      }),
    ]),
  );

  return { headSha, evals: listAssessmentEvalTiles({ visible, runsByEval }) };
}
