import { eq } from "drizzle-orm";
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
  const [updated] = await database
    .update(githubImportBatch)
    .set({ status: GithubImportBatchStatus.Running, startedAt: new Date() })
    .where(eq(githubImportBatch.id, batchId))
    .returning({ isSearchableOnImport: githubImportBatch.isSearchableOnImport });
  if (!updated) throw new ImportBatchNotFoundError();

  return updated;
}
