import { and, eq, ne } from "drizzle-orm";
import { GithubImportBatchStatus } from "@/lib/enums/imports";
import { ImportBatchNotFoundError } from "@/lib/errors/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartImportBatchInput = {
  batchId: string;
  database?: DbOrTransaction;
};

type StartedImportBatch = {
  isSearchableOnImport: boolean;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Mark a batch running and read the searchability flag its items should carry. */
export async function startImportBatch({
  batchId,
  database = db,
}: StartImportBatchInput): Promise<StartedImportBatch> {
  // Scoped so a duplicate event cannot drag a finished batch back to Running,
  // where it would sit forever with no unfinished items left to complete it.
  const [updated] = await database
    .update(githubImportBatch)
    .set({ status: GithubImportBatchStatus.Running, startedAt: new Date() })
    .where(
      and(
        eq(githubImportBatch.id, batchId),
        ne(githubImportBatch.status, GithubImportBatchStatus.Completed),
      ),
    )
    .returning({ isSearchableOnImport: githubImportBatch.isSearchableOnImport });
  if (updated) return updated;

  const [completed] = await database
    .select({ isSearchableOnImport: githubImportBatch.isSearchableOnImport })
    .from(githubImportBatch)
    .where(eq(githubImportBatch.id, batchId))
    .limit(1);
  if (!completed) throw new ImportBatchNotFoundError();

  return completed;
}
