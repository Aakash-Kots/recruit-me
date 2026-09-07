import { desc, eq } from "drizzle-orm";
import type { ImportBatchSummary } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch, user } from "@/server/db/schema";
import { toGithubImportBatchStatus } from "@/server/services/imports/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListImportBatchesInput = {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** List every import batch for the admin screen, most recently created first. */
export async function listImportBatches({
  database = db,
}: ListImportBatchesInput = {}): Promise<ImportBatchSummary[]> {
  const rows = await database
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
    // Left, not inner: createdByUserId is onDelete "set null" so the record of
    // what was loaded outlives the staff account, and must still list.
    .leftJoin(user, eq(user.id, githubImportBatch.createdByUserId))
    .orderBy(desc(githubImportBatch.createdAt));

  return rows.map((row) => ({
    ...row,
    status: toGithubImportBatchStatus(row.status),
  }));
}
