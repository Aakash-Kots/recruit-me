import { and, eq } from "drizzle-orm";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import type { PendingImportItem } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportItem } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingImportItemsInput = {
  batchId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Ids and logins only: the fan-out step this feeds is memoized by Inngest, and
// step output is capped well below what a thousand full item rows would cost.
/** List a batch's still-pending items, for the fan-out to slice and process. */
export async function listPendingImportItems({
  batchId,
  database = db,
}: ListPendingImportItemsInput): Promise<PendingImportItem[]> {
  return database
    .select({ id: githubImportItem.id, login: githubImportItem.login })
    .from(githubImportItem)
    .where(
      and(
        eq(githubImportItem.batchId, batchId),
        eq(githubImportItem.status, GithubImportItemStatus.Pending),
      ),
    );
}
