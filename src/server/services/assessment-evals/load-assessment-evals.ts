import { and, eq } from "drizzle-orm";
import { ASSESSMENT_COLLECTED_STATUSES } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { listAssessmentEvalTiles } from "@/lib/helpers/assessment-evals/list-assessment-eval-tiles";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import {
  toAssessmentEvalRunView,
  toEvalCalibrationLevels,
} from "@/lib/helpers/assessment-evals/to-assessment-eval-run-view";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import {
  parseIncidentEvidenceKey,
  resolveIncidentEvidence,
} from "@/lib/helpers/eval-incidents/eval-incident-evidence-key";
import { toEvalIncidentView } from "@/lib/helpers/eval-incidents/steering-scoring";
import type {
  AssessmentEvalBoard,
  StoredEvalRunRecord,
} from "@/lib/types/assessment-evals";
import type {
  EvalIncidentView,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import {
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { listEvalRunAttempts } from "@/server/services/assessment-evals/list-eval-run-attempts";
import { loadSteeringAttemptTiming } from "@/server/services/eval-incidents/helpers";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";
import { resolveGithubEvidence } from "@/server/services/assessment-activity/resolve-github-evidence";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentEvalsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type LoadSteeringIncidentsInput = {
  run: StoredEvalRunRecord | undefined;
  sessionRecordId: string | null;
  database: DbOrTransaction;
};

type LoadedSteeringIncidents = {
  stored: StoredEvalIncident[];
  views: EvalIncidentView[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A Steering run's current incidents, as stored and as the report shows them. */
async function loadSteeringIncidents({
  run,
  sessionRecordId,
  database,
}: LoadSteeringIncidentsInput): Promise<LoadedSteeringIncidents> {
  if (run === undefined || sessionRecordId === null) {
    return { stored: [], views: [] };
  }
  const [stored, timing] = await Promise.all([
    listEvalIncidents({ runId: run.id, attempt: run.attempt, database }),
    loadSteeringAttemptTiming({ sessionRecordId, database }),
  ]);
  return {
    stored,
    views:
      timing === null
        ? []
        : stored.map((incident) => toEvalIncidentView(incident, timing)),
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

  const visible = toAssessmentEvals(row.evals);
  const headSha = row.submissionHeadSha;
  if (
    !ASSESSMENT_COLLECTED_STATUSES.includes(toAssessmentStatus(row.status)) ||
    headSha === null
  ) {
    return {
      headSha: null,
      evals: listAssessmentEvalTiles({
        visible,
        runsByEval: new Map(),
        calibrationLevelsByEval: new Map(),
        headRuns: [],
      }),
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
  const runs = runRows.map(
    (run): StoredEvalRunRecord => ({
      ...run,
      eval: toAssessmentEval(run.eval),
      status: toAssessmentEvalRunStatus(run.status),
      codeTaskType: toCodeTaskType(run.codeTaskType),
    }),
  );

  const steeringRow = runRows.find(
    (run) => run.eval === AssessmentEval.Steering,
  );
  const steeringIncidents = await loadSteeringIncidents({
    run: runs.find((run) => run.eval === AssessmentEval.Steering),
    sessionRecordId: steeringRow?.sessionRecordId ?? null,
    database,
  });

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
  const incidentKeys = evidenceKeys.filter(
    (key) => parseIncidentEvidenceKey(key) !== null,
  );
  const [githubResolutions, attemptsByRun] = await Promise.all([
    resolveGithubEvidence({
      assessmentId,
      keys: evidenceKeys.filter((key) => !incidentKeys.includes(key)),
      database,
    }),
    listEvalRunAttempts({ runIds: runs.map((run) => run.id), database }),
  ]);
  const resolutionsByKey = new Map(
    [
      ...githubResolutions,
      ...resolveIncidentEvidence({
        keys: incidentKeys,
        incidents: steeringIncidents.stored,
      }),
    ].map((resolution) => [resolution.key, resolution]),
  );
  const headRuns = runs.map((run) => ({
    runId: run.id,
    eval: run.eval,
    status: run.status,
    attempt: run.attempt,
  }));

  const runsByEval = new Map(
    runs.map((run) => [
      run.eval,
      toAssessmentEvalRunView({
        run,
        headSha,
        repositoryHtmlUrl: repository?.htmlUrl ?? null,
        resolutions: resolutionsByKey,
        earlierAttempts: attemptsByRun.get(run.id) ?? [],
        headRuns,
        incidents:
          run.eval === AssessmentEval.Steering ? steeringIncidents.views : [],
      }),
    ]),
  );
  const calibrationLevelsByEval = new Map(
    runs.flatMap((run) => {
      const levels = toEvalCalibrationLevels(run);
      return levels === null ? [] : [[run.eval, levels] as const];
    }),
  );

  return {
    headSha,
    evals: listAssessmentEvalTiles({
      visible,
      runsByEval,
      calibrationLevelsByEval,
      headRuns,
    }),
  };
}
