import { and, eq, ne } from "drizzle-orm";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import { SESSION_RECORD_VERSION } from "@/lib/constants/session-record";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import {
  SessionRecordNotFoundError,
  SessionRecordScopeOpenError,
} from "@/lib/errors/session-record";
import { resolveCaptureIngestCloseAt } from "@/lib/helpers/capture/resolve-capture-ingest-close-at";
import type { SessionRecordClaim } from "@/lib/types/session-record";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope, sessionRecord } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimSessionRecordInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A failed or abandoned build is reopened with the current close, since a
// cancel after the submit can move the scope's end later.
/** Claim the session record for an attempt's submitted head, or find the ready one; null when the attempt has no scope. */
export async function claimSessionRecord({
  assessmentId,
  headSha,
  database = db,
}: ClaimSessionRecordInput): Promise<SessionRecordClaim | null> {
  const [scope] = await database
    .select({ id: captureScope.id, endedAt: captureScope.endedAt })
    .from(captureScope)
    .where(
      and(
        eq(captureScope.kind, CaptureScopeKind.Assessment),
        eq(captureScope.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (!scope) return null;
  if (scope.endedAt === null) throw new SessionRecordScopeOpenError();

  const cutoffAt = resolveCaptureIngestCloseAt(scope.endedAt);
  const key = {
    scopeId: scope.id,
    headSha,
    version: SESSION_RECORD_VERSION,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
  };
  const [claimed] = await database
    .insert(sessionRecord)
    .values({ ...key, status: SessionRecordStatus.Building, cutoffAt })
    .onConflictDoUpdate({
      target: [
        sessionRecord.scopeId,
        sessionRecord.headSha,
        sessionRecord.version,
        sessionRecord.projectorVersion,
      ],
      set: { status: SessionRecordStatus.Building, cutoffAt },
      setWhere: ne(sessionRecord.status, SessionRecordStatus.Ready),
    })
    .returning({ id: sessionRecord.id });
  if (claimed) {
    return {
      sessionRecordId: claimed.id,
      scopeId: scope.id,
      isReady: false,
      cutoffAt: cutoffAt.toISOString(),
    };
  }

  // The upsert skipped the row, so it is already ready.
  const [ready] = await database
    .select({ id: sessionRecord.id, cutoffAt: sessionRecord.cutoffAt })
    .from(sessionRecord)
    .where(
      and(
        eq(sessionRecord.scopeId, key.scopeId),
        eq(sessionRecord.headSha, key.headSha),
        eq(sessionRecord.version, key.version),
        eq(sessionRecord.projectorVersion, key.projectorVersion),
      ),
    )
    .limit(1);
  if (!ready) throw new SessionRecordNotFoundError();
  return {
    sessionRecordId: ready.id,
    scopeId: scope.id,
    isReady: true,
    cutoffAt: ready.cutoffAt.toISOString(),
  };
}
