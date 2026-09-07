import { and, eq, sql } from "drizzle-orm";
import { GithubImportBatchStatus, GithubImportItemStatus } from "@/lib/enums/imports";
import { ImportBatchNotFoundError } from "@/lib/errors/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch, githubImportItem } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RetryFailedImportItemsInput = {
  batchId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only isRetryable items reopen: an unrecognised-login row or a "no such GitHub
// account" row will fail identically on every retry, so resetting it would only
// spend another run finding the same answer.
/** Reopen a batch's retryable failed items to Pending, and reopen the batch to run again. */
export async function retryFailedImportItems({
  batchId,
  database = db,
}: RetryFailedImportItemsInput): Promise<number> {
  return database.transaction(async (transaction) => {
    const reset = await transaction
      .update(githubImportItem)
      .set({
        status: GithubImportItemStatus.Pending,
        error: null,
        completedAt: null,
      })
      .where(
        and(
          eq(githubImportItem.batchId, batchId),
          eq(githubImportItem.status, GithubImportItemStatus.Failed),
          eq(githubImportItem.isRetryable, true),
        ),
      )
      .returning({ id: githubImportItem.id });

    if (reset.length === 0) return 0;

    const [updatedBatch] = await transaction
      .update(githubImportBatch)
      .set({
        failedCount: sql`${githubImportBatch.failedCount} - ${reset.length}`,
        status: GithubImportBatchStatus.Running,
        completedAt: null,
      })
      .where(eq(githubImportBatch.id, batchId))
      .returning({ id: githubImportBatch.id });
    if (!updatedBatch) throw new ImportBatchNotFoundError();

    return reset.length;
  });
}
