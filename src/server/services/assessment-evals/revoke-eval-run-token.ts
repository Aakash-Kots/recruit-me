import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevokeEvalRunTokenInput = {
  runId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Tidy-up, not the guard: a token only authenticates on a running row, so every
// exit from running has already disabled it.
/** Forget a run's model-proxy token. Idempotent. */
export async function revokeEvalRunToken({
  runId,
  database = db,
}: RevokeEvalRunTokenInput): Promise<void> {
  await database
    .update(assessmentEvalRun)
    .set({ tokenHash: null })
    .where(eq(assessmentEvalRun.id, runId));
}
