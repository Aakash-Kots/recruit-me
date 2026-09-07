import { and, eq, inArray } from "drizzle-orm";
import { UNFINISHED_IMPORT_ITEM_STATUSES } from "@/lib/constants/imports";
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
        // Running included: a run that died after claiming an item leaves it
        // there, and re-working one is safe because the activity is idempotent.
        inArray(githubImportItem.status, UNFINISHED_IMPORT_ITEM_STATUSES),
      ),
    );
}
