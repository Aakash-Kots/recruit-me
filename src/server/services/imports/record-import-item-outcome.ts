import { and, eq, inArray, sql } from "drizzle-orm";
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
/* Constants */
// /////////////////////////////////////////////

// The statuses an item may still be moved out of; anything else has already
// been counted once and must never be counted again.
const NON_TERMINAL_ITEM_STATUSES = [
  GithubImportItemStatus.Pending,
  GithubImportItemStatus.Running,
];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction, so a batch's counts can never disagree with the rows they
// summarise; the increment is SQL-side so two items finishing cannot race.
/** Write an item's terminal outcome, roll it into the batch counts, and complete the batch. */
export async function recordImportItemOutcome({
  itemId,
  batchId,
  outcome,
  database = db,
}: RecordImportItemOutcomeInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const completedAt = new Date();

    const [transitionedItem] = await transaction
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
      .where(
        and(
          eq(githubImportItem.id, itemId),
          inArray(githubImportItem.status, NON_TERMINAL_ITEM_STATUSES),
        ),
      )
      .returning({ id: githubImportItem.id });

    // A retried activity re-records an outcome the first attempt already wrote.
    // Without this the counts move twice for one item and the batch completes early.
    if (transitionedItem === undefined) return;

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
