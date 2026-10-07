import { asc, inArray, lt } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotThread } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PurgeDeletedCopilotThreadsServiceInput = {
  /** Threads deleted before this instant are past retention. */
  cutoff: Date;
  limit: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Postgres DELETE takes no LIMIT, so the batch is bounded by an id subquery. Messages
// and actions cascade from the thread row.
/** Permanently delete the oldest threads deleted before the cutoff, returning how many went. */
export async function purgeDeletedCopilotThreads({
  cutoff,
  limit,
  database = db,
}: PurgeDeletedCopilotThreadsServiceInput): Promise<number> {
  const expired = database
    .select({ id: copilotThread.id })
    .from(copilotThread)
    .where(lt(copilotThread.deletedAt, cutoff))
    .orderBy(asc(copilotThread.deletedAt))
    .limit(limit);
  const purged = await database
    .delete(copilotThread)
    .where(inArray(copilotThread.id, expired))
    .returning({ id: copilotThread.id });
  return purged.length;
}
