import { and, desc, eq } from "drizzle-orm";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import type { LatestReadyRecord } from "@/lib/types/capture-query";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { sessionRecord } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindLatestReadyRecordInput = {
  scopeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** A scope's newest ready session record by build time, or null before the first is built. */
export async function findLatestReadyRecord({
  scopeId,
  database = dbRead,
}: FindLatestReadyRecordInput): Promise<LatestReadyRecord | null> {
  const [record] = await database
    .select({ id: sessionRecord.id, builtAt: sessionRecord.builtAt })
    .from(sessionRecord)
    .where(
      and(
        eq(sessionRecord.scopeId, scopeId),
        eq(sessionRecord.status, SessionRecordStatus.Ready),
      ),
    )
    .orderBy(desc(sessionRecord.builtAt))
    .limit(1);
  // Building stamps built_at as it flips the record ready, so a ready row always has one.
  return record?.builtAt ? { id: record.id, builtAt: record.builtAt } : null;
}
