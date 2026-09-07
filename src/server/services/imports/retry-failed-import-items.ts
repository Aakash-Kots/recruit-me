import { and, count, eq, inArray, sql } from "drizzle-orm";
import {
  ACTIVE_IMPORT_BATCH_STATUSES,
  UNFINISHED_IMPORT_ITEM_STATUSES,
} from "@/lib/constants/imports";
import { GithubImportBatchStatus, GithubImportItemStatus } from "@/lib/enums/imports";
import {
  ImportBatchNotFoundError,
  ImportBatchRunningError,
} from "@/lib/errors/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch, githubImportItem } from "@/server/db/schema";
import { toGithubImportBatchStatus } from "@/server/services/imports/helpers";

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

// Only isRetryable rows reopen: an unrecognised login fails identically every
// time, so resetting it would spend another run finding the same answer.
/** Reopen a batch's retryable failures and resume it, returning how many items will run. */
export async function retryFailedImportItems({
  batchId,
  database = db,
}: RetryFailedImportItemsInput): Promise<number> {
  return database.transaction(async (transaction) => {
    // Locked and checked first: a run in flight has already listed its pending
    // items, and the event this retry queues is dropped by the singleton, so
    // reopening now would strand the batch Running with work nobody picks up.
    const [batch] = await transaction
      .select({ status: githubImportBatch.status })
      .from(githubImportBatch)
      .where(eq(githubImportBatch.id, batchId))
      .for("update")
      .limit(1);

    if (batch === undefined) throw new ImportBatchNotFoundError();
    const batchStatus = toGithubImportBatchStatus(batch.status);
    if (batchStatus !== null && ACTIVE_IMPORT_BATCH_STATUSES.includes(batchStatus)) {
      throw new ImportBatchRunningError();
    }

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

    // A run that died mid-batch leaves items Pending or Running, not Failed, so
    // reopening failures alone would report nothing to do and leave the batch
    // stuck. Resuming counts that outstanding work too.
    const [outstanding] = await transaction
      .select({ count: count() })
      .from(githubImportItem)
      .where(
        and(
          eq(githubImportItem.batchId, batchId),
          inArray(githubImportItem.status, UNFINISHED_IMPORT_ITEM_STATUSES),
        ),
      );

    const resumableCount = outstanding?.count ?? reset.length;
    if (resumableCount === 0) return 0;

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

    return resumableCount;
  });
}
