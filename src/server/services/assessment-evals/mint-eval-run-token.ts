import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { EvalRunNotRunningError } from "@/lib/errors/assessment-evals";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintEvalRunTokenInput = {
  runId: string;
  attempt: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only the hash is stored. The plaintext goes straight into a sandbox command's
// env and must never be returned from an Inngest step, which would persist it.
/** Issue the model-proxy token for a running attempt, replacing any earlier one. */
export async function mintEvalRunToken({
  runId,
  attempt,
  database = db,
}: MintEvalRunTokenInput): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = await toSha256Hex(token);

  const [minted] = await database
    .update(assessmentEvalRun)
    .set({ tokenHash })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.attempt, attempt),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
      ),
    )
    .returning({ id: assessmentEvalRun.id });

  if (minted === undefined) throw new EvalRunNotRunningError();

  return token;
}
