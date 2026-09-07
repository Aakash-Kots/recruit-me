import { and, eq } from "drizzle-orm";
import { GithubImportBatchStatus } from "@/lib/enums/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkImportBatchFailedInput = {
  batchId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped to Running so a run's onFailure can never downgrade a batch that a
// concurrent, already-successful completion write already moved to Completed.
/** Mark a still-running batch Failed, reporting whether the guarded transition applied. */
export async function markImportBatchFailed({
  batchId,
  database = db,
}: MarkImportBatchFailedInput): Promise<boolean> {
  const updated = await database
    .update(githubImportBatch)
    .set({ status: GithubImportBatchStatus.Failed, completedAt: new Date() })
    .where(
      and(
        eq(githubImportBatch.id, batchId),
        eq(githubImportBatch.status, GithubImportBatchStatus.Running),
      ),
    )
    .returning({ id: githubImportBatch.id });

  return updated.length > 0;
}
