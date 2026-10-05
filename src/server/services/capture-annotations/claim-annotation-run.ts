import { and, eq, ne } from "drizzle-orm";
import { CAPTURE_PROMPT_INTENT_VERSION } from "@/lib/constants/capture";
import { CaptureAnnotationRunStatus } from "@/lib/enums/capture";
import { SessionRecordNotFoundError } from "@/lib/errors/session-record";
import { listPromptIntentItems } from "@/lib/helpers/capture-annotations/list-prompt-intent-items";
import type { CaptureAnnotationRequestedEvent } from "@/lib/schemas";
import type { CaptureAnnotationRunClaim } from "@/lib/types/capture-annotations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotationRun } from "@/server/db/schema";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimAnnotationRunInput = CaptureAnnotationRequestedEvent & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A failed or abandoned run is reopened in place. It holds no rows, since a
// run's rows are written in the same transaction that completes it.
/** Claim the labelling run of one kind over a session record, or find the completed one. */
export async function claimAnnotationRun({
  sessionRecordId,
  kind,
  database = db,
}: ClaimAnnotationRunInput): Promise<CaptureAnnotationRunClaim> {
  const { scopeId, record } = await loadSessionRecord({
    sessionRecordId,
    database,
  });
  const [claimed] = await database
    .insert(captureAnnotationRun)
    .values({
      scopeId,
      sessionRecordId,
      kind,
      version: CAPTURE_PROMPT_INTENT_VERSION,
      status: CaptureAnnotationRunStatus.Running,
    })
    .onConflictDoUpdate({
      target: [
        captureAnnotationRun.sessionRecordId,
        captureAnnotationRun.kind,
        captureAnnotationRun.version,
      ],
      set: {
        status: CaptureAnnotationRunStatus.Running,
        startedAt: new Date(),
      },
      setWhere: ne(
        captureAnnotationRun.status,
        CaptureAnnotationRunStatus.Completed,
      ),
    })
    .returning({ id: captureAnnotationRun.id });
  if (claimed) {
    return {
      runId: claimed.id,
      isCompleted: false,
      turnIds: listPromptIntentItems(record).map(({ turnId }) => turnId),
    };
  }

  // The upsert skipped the row, so it is already completed.
  const [completed] = await database
    .select({ id: captureAnnotationRun.id })
    .from(captureAnnotationRun)
    .where(
      and(
        eq(captureAnnotationRun.sessionRecordId, sessionRecordId),
        eq(captureAnnotationRun.kind, kind),
        eq(captureAnnotationRun.version, CAPTURE_PROMPT_INTENT_VERSION),
      ),
    )
    .limit(1);
  if (!completed) throw new SessionRecordNotFoundError();
  return { runId: completed.id, isCompleted: true, turnIds: [] };
}
