import { eq, sql } from "drizzle-orm";
import { GithubImportBatchStatus, GithubImportItemStatus } from "@/lib/enums/imports";
import { ImportBatchNotFoundError } from "@/lib/errors/imports";
import type { ImportGithubLoginOutcome } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch, githubImportItem } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordImportItemOutcomeInput = {
  itemId: string;
  batchId: string;
  outcome: ImportGithubLoginOutcome;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The single writer of a terminal item outcome. Everything here runs in one
// transaction so a batch's counts can never disagree with the rows they
// summarise: the item write, the count increment, and the completion check all
// land together, and the increment is SQL-side so two items finishing at once
// can never race a read-then-write.
/** Write one item's terminal outcome, roll it into the batch's counts, and complete the batch if that was the last item. */
export async function recordImportItemOutcome({
  itemId,
  batchId,
  outcome,
  database = db,
}: RecordImportItemOutcomeInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const completedAt = new Date();

    await transaction
      .update(githubImportItem)
      .set(
        outcome.status === GithubImportItemStatus.Failed
          ? {
              status: outcome.status,
              error: outcome.error,
              isRetryable: outcome.isRetryable,
              completedAt,
            }
          : {
              status: outcome.status,
              candidateProfileId: outcome.candidateProfileId,
              error: null,
              completedAt,
            },
      )
      .where(eq(githubImportItem.id, itemId));

    const countIncrement =
      outcome.status === GithubImportItemStatus.Imported
        ? { importedCount: sql`${githubImportBatch.importedCount} + 1` }
        : outcome.status === GithubImportItemStatus.Skipped
          ? { skippedCount: sql`${githubImportBatch.skippedCount} + 1` }
          : { failedCount: sql`${githubImportBatch.failedCount} + 1` };

    const [updatedBatch] = await transaction
      .update(githubImportBatch)
      .set(countIncrement)
      .where(eq(githubImportBatch.id, batchId))
      .returning({
        status: githubImportBatch.status,
        totalCount: githubImportBatch.totalCount,
        importedCount: githubImportBatch.importedCount,
        skippedCount: githubImportBatch.skippedCount,
        failedCount: githubImportBatch.failedCount,
      });
    if (!updatedBatch) throw new ImportBatchNotFoundError();

    const terminalCount =
      updatedBatch.importedCount +
      updatedBatch.skippedCount +
      updatedBatch.failedCount;

    // Guarded on Running so a batch onFailure already marked Failed is never
    // resurrected by a late-finishing item.
    if (
      terminalCount >= updatedBatch.totalCount &&
      updatedBatch.status === GithubImportBatchStatus.Running
    ) {
      await transaction
        .update(githubImportBatch)
        .set({ status: GithubImportBatchStatus.Completed, completedAt })
        .where(eq(githubImportBatch.id, batchId));
    }
  });
}
