import { eq, sql } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCandidateAiSpendInput = {
  assessmentId: string;
  costNanoUsd: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An increment in SQL, not a read-modify-write, so concurrent streams finishing
// together never drop one another's spend.
/** Add one proxied response's cost to its assessment's AI spend. */
export async function recordCandidateAiSpend({
  assessmentId,
  costNanoUsd,
  database = db,
}: RecordCandidateAiSpendInput): Promise<void> {
  if (costNanoUsd <= 0) return;
  await database
    .update(assessment)
    .set({ aiSpentNanoUsd: sql`${assessment.aiSpentNanoUsd} + ${costNanoUsd}` })
    .where(eq(assessment.id, assessmentId));
}
