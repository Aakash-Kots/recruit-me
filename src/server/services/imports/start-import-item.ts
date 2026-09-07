import { and, eq } from "drizzle-orm";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportItem } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartImportItemInput = {
  itemId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped to Pending so a replayed step cannot drag a finished item backwards
// out of its terminal status.
/** Mark one item as being worked on, so a long batch shows progress. */
export async function startImportItem({
  itemId,
  database = db,
}: StartImportItemInput): Promise<void> {
  await database
    .update(githubImportItem)
    .set({ status: GithubImportItemStatus.Running, startedAt: new Date() })
    .where(
      and(
        eq(githubImportItem.id, itemId),
        eq(githubImportItem.status, GithubImportItemStatus.Pending),
      ),
    );
}
