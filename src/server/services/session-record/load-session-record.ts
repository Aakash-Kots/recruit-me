import { and, eq } from "drizzle-orm";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import { SessionRecordNotFoundError } from "@/lib/errors/session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type { LoadedSessionRecord } from "@/lib/types/session-record";
import { db, type DbOrTransaction } from "@/server/db/client";
import { sessionRecord } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadSessionRecordInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Load a ready session record, throwing when it is gone or not yet built. */
export async function loadSessionRecord({
  sessionRecordId,
  database = db,
}: LoadSessionRecordInput): Promise<LoadedSessionRecord> {
  const [row] = await database
    .select({
      scopeId: sessionRecord.scopeId,
      record: sessionRecord.record,
    })
    .from(sessionRecord)
    .where(
      and(
        eq(sessionRecord.id, sessionRecordId),
        eq(sessionRecord.status, SessionRecordStatus.Ready),
      ),
    )
    .limit(1);
  if (!row?.record) throw new SessionRecordNotFoundError();
  return {
    id: sessionRecordId,
    scopeId: row.scopeId,
    record: toSessionRecord(row.record),
  };
}
