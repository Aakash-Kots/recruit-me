import { and, eq } from "drizzle-orm";
import { ASSESSMENT_COLLECTED_STATUSES } from "@/lib/constants/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { listAssessmentEvalTiles } from "@/lib/helpers/assessment-evals/list-assessment-eval-tiles";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
  toAssessmentEvals,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toAssessmentEvalRunView } from "@/lib/helpers/assessment-evals/to-assessment-eval-run-view";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type {
  AssessmentEvalBoard,
  StoredEvalRunRecord,
} from "@/lib/types/assessment-evals";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import {
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { listEvalRunAttempts } from "@/server/services/assessment-evals/list-eval-run-attempts";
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
  const runs = runRows.map(
    (run): StoredEvalRunRecord => ({
      ...run,
      eval: toAssessmentEval(run.eval),
      status: toAssessmentEvalRunStatus(run.status),
      codeTaskType: toCodeTaskType(run.codeTaskType),
    }),
  );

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
  const [resolutions, attemptsByRun] = await Promise.all([
    resolveGithubEvidence({ assessmentId, keys: evidenceKeys, database }),
    listEvalRunAttempts({ runIds: runs.map((run) => run.id), database }),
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
        earlierAttempts: attemptsByRun.get(run.id) ?? [],
      }),
    ]),
  );

  return { headSha, evals: listAssessmentEvalTiles({ visible, runsByEval }) };
}
