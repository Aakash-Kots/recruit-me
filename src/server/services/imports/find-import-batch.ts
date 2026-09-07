import { asc, eq } from "drizzle-orm";
import { toGithubSyncStatus } from "@/lib/helpers/github/to-github-sync-status";
import type { ImportBatchDetail } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  githubAccount,
  githubImportBatch,
  githubImportItem,
  user,
} from "@/server/db/schema";
import {
  toGithubImportBatchStatus,
  toGithubImportItemStatus,
} from "@/server/services/imports/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindImportBatchInput = {
  batchId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Left joins throughout: most items have no profile yet, and a profile with no
// GitHub account row is normal for the instant between insert and its first sync.
/** Read a batch and its items, joined to the profile and sync status each one produced. */
export async function findImportBatch({
  batchId,
  database = db,
}: FindImportBatchInput): Promise<ImportBatchDetail | null> {
  const [batchRow] = await database
    .select({
      id: githubImportBatch.id,
      status: githubImportBatch.status,
      note: githubImportBatch.note,
      isSearchableOnImport: githubImportBatch.isSearchableOnImport,
      totalCount: githubImportBatch.totalCount,
      importedCount: githubImportBatch.importedCount,
      skippedCount: githubImportBatch.skippedCount,
      failedCount: githubImportBatch.failedCount,
      createdByUserId: githubImportBatch.createdByUserId,
      createdByName: user.name,
      startedAt: githubImportBatch.startedAt,
      completedAt: githubImportBatch.completedAt,
      createdAt: githubImportBatch.createdAt,
    })
    .from(githubImportBatch)
    .leftJoin(user, eq(user.id, githubImportBatch.createdByUserId))
    .where(eq(githubImportBatch.id, batchId))
    .limit(1);
  if (!batchRow) return null;

  const itemRows = await database
    .select({
      id: githubImportItem.id,
      login: githubImportItem.login,
      status: githubImportItem.status,
      error: githubImportItem.error,
      isRetryable: githubImportItem.isRetryable,
      candidateProfileId: githubImportItem.candidateProfileId,
      candidateDisplayName: candidateProfile.displayName,
      githubSyncStatus: githubAccount.syncStatus,
      githubSyncError: githubAccount.lastSyncError,
      startedAt: githubImportItem.startedAt,
      completedAt: githubImportItem.completedAt,
    })
    .from(githubImportItem)
    .leftJoin(
      candidateProfile,
      eq(candidateProfile.id, githubImportItem.candidateProfileId),
    )
    .leftJoin(
      githubAccount,
      eq(githubAccount.candidateProfileId, githubImportItem.candidateProfileId),
    )
    .where(eq(githubImportItem.batchId, batchId))
    .orderBy(asc(githubImportItem.login));

  return {
    batch: { ...batchRow, status: toGithubImportBatchStatus(batchRow.status) },
    items: itemRows.map((row) => ({
      ...row,
      status: toGithubImportItemStatus(row.status),
      githubSyncStatus: toGithubSyncStatus(row.githubSyncStatus),
    })),
  };
}
