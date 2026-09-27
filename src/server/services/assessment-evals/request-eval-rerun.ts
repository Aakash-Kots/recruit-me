import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalRunNotFoundError } from "@/lib/errors/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { RerunEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { rerunEvalRun } from "@/server/services/assessment-evals/rerun-eval-run";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RequestAssessmentEvalRerunInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  eval: AssessmentEval;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed by eval rather than run id so a manager can only ever re-run the run
// judging the head the candidate submitted, never a stale one.
/** Re-run one eval on an assessment's submitted head, for a workspace manager. */
export async function requestAssessmentEvalRerun({
  organizationId,
  actorUserId,
  assessmentId,
  eval: assessmentEval,
  database = db,
}: RequestAssessmentEvalRerunInput): Promise<RerunEvalRun> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });
  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (row === null) throw new AssessmentNotFoundError();
  if (row.submissionHeadSha === null) throw new EvalRunNotFoundError();

  const [run] = await database
    .select({ id: assessmentEvalRun.id })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.eval, assessmentEval),
        eq(assessmentEvalRun.headSha, row.submissionHeadSha),
      ),
    )
    .limit(1);
  if (run === undefined) throw new EvalRunNotFoundError();

  return rerunEvalRun({ runId: run.id, database });
}
