import { and, eq } from "drizzle-orm";
import { EVAL_MODEL_PROXY_EVALS } from "@/lib/constants/code-review";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { EvalRunNotAuthenticatedError } from "@/lib/errors/assessment-evals";
import { toAssessmentEval } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { AuthenticatedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateEvalRunTokenInput = {
  token: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The status is part of the lookup, so a token outlives nothing: once the run
// stores, fails, settles or is re-run, the same hash matches no row.
/** Resolve a presented model-proxy token to the running eval run that holds it. */
export async function authenticateEvalRunToken({
  token,
  database = db,
}: AuthenticateEvalRunTokenInput): Promise<AuthenticatedEvalRun> {
  const tokenHash = await toSha256Hex(token);
  const hashPrefix = tokenHash.slice(0, 12);

  const [row] = await database
    .select({
      id: assessmentEvalRun.id,
      attempt: assessmentEvalRun.attempt,
      eval: assessmentEvalRun.eval,
      costNanoUsd: assessmentEvalRun.costNanoUsd,
    })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.tokenHash, tokenHash),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
      ),
    )
    .limit(1);

  if (row === undefined) {
    console.error(
      `[eval-model-proxy] auth REJECTED: no running eval run has token_hash ${hashPrefix}…`,
    );
    throw new EvalRunNotAuthenticatedError();
  }

  const assessmentEval = toAssessmentEval(row.eval);
  if (!EVAL_MODEL_PROXY_EVALS.includes(assessmentEval)) {
    console.error(
      `[eval-model-proxy] auth REJECTED: run ${row.id} matched token ${hashPrefix}… but eval "${assessmentEval}" may not use the proxy`,
    );
    throw new EvalRunNotAuthenticatedError();
  }

  return {
    runId: row.id,
    attempt: row.attempt,
    eval: assessmentEval,
    costNanoUsd: row.costNanoUsd,
  };
}
