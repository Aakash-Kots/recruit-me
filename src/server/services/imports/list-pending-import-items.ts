import { and, eq, inArray } from "drizzle-orm";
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
/* Constants */
// /////////////////////////////////////////////

// Running is included because a run that died after claiming an item leaves it
// there, and nothing else reopens it; re-working one is safe because the
// activity reuses whatever the first attempt already recorded.
const UNFINISHED_ITEM_STATUSES = [
  GithubImportItemStatus.Pending,
  GithubImportItemStatus.Running,
];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Ids and logins only: the fan-out step this feeds is memoized by Inngest, and
// step output is capped well below what a thousand full item rows would cost.
/** List a batch's unfinished items, for the fan-out to slice and process. */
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
        inArray(githubImportItem.status, UNFINISHED_ITEM_STATUSES),
      ),
    );
}
