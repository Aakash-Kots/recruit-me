import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { EvalRunNotFoundError } from "@/lib/errors/assessment-evals";
import { toAssessmentEval } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { ManagedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindEvalRunForManagerInput = {
  runId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One eval run, for a manager of the workspace whose assessment it judges. */
export async function findEvalRunForManager({
  runId,
  userId,
  database = db,
}: FindEvalRunForManagerInput): Promise<ManagedEvalRun> {
  const [row] = await database
    .select({
      attempt: assessmentEvalRun.attempt,
      eval: assessmentEvalRun.eval,
      organizationId: assessment.organizationId,
    })
    .from(assessmentEvalRun)
    .innerJoin(assessment, eq(assessment.id, assessmentEvalRun.assessmentId))
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);
  if (row === undefined) throw new EvalRunNotFoundError();

  await assertOrganizationRole({
    organizationId: row.organizationId,
    userId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });
  return { runId, attempt: row.attempt, eval: toAssessmentEval(row.eval) };
}
