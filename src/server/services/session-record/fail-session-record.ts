import { and, eq, inArray } from "drizzle-orm";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import { SESSION_RECORD_VERSION } from "@/lib/constants/session-record";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope, sessionRecord } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailSessionRecordInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed like the claim, since a failed run's handler sees only its event.
// Guarded on building, so a late failure never undoes a ready record.
/** Mark the build of an attempt's session record failed, so the next claim reopens it. */
export async function failSessionRecord({
  assessmentId,
  headSha,
  database = db,
}: FailSessionRecordInput): Promise<void> {
  await database
    .update(sessionRecord)
    .set({ status: SessionRecordStatus.Failed })
    .where(
      and(
        inArray(
          sessionRecord.scopeId,
          database
            .select({ id: captureScope.id })
            .from(captureScope)
            .where(eq(captureScope.assessmentId, assessmentId)),
        ),
        eq(sessionRecord.headSha, headSha),
        eq(sessionRecord.version, SESSION_RECORD_VERSION),
        eq(sessionRecord.projectorVersion, CAPTURE_PROJECTOR_VERSION),
        eq(sessionRecord.status, SessionRecordStatus.Building),
      ),
    );
}
