import { eq } from "drizzle-orm";
import type { ImportItemProgress } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportItem } from "@/server/db/schema";
import { toGithubImportItemStatus } from "@/server/services/imports/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindImportItemInput = {
  itemId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read before working an item, so a retried activity can tell an attempt it
// already finished from one it has yet to start.
/** Read how far one import item has got, or null when no such item exists. */
export async function findImportItem({
  itemId,
  database = db,
}: FindImportItemInput): Promise<ImportItemProgress | null> {
  const [row] = await database
    .select({
      status: githubImportItem.status,
      candidateProfileId: githubImportItem.candidateProfileId,
    })
    .from(githubImportItem)
    .where(eq(githubImportItem.id, itemId))
    .limit(1);

  if (row === undefined) return null;
  return {
    status: toGithubImportItemStatus(row.status),
    candidateProfileId: row.candidateProfileId,
  };
}
