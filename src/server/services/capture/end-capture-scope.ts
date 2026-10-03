import { eq, sql } from "drizzle-orm";
import { CaptureScopeKind } from "@/lib/enums/capture";
import type { CaptureScopeSubject } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EndCaptureScopeInput = {
  subject: CaptureScopeSubject;
  endedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only ever moves the end later, so a cancel after a submit restarts the grace
// from the cancel; `greatest` skips a null end and never lands before the start.
// A subject with no scope, from before scopes existed, is left alone.
/** Stamp when a capture scope's subject stopped taking work. */
export async function endCaptureScope({
  subject,
  endedAt,
  database = db,
}: EndCaptureScopeInput): Promise<void> {
  await database
    .update(captureScope)
    .set({
      endedAt: sql`greatest(${captureScope.endedAt}, ${sql.param(endedAt, captureScope.endedAt)}, ${captureScope.startedAt})`,
    })
    .where(
      subject.kind === CaptureScopeKind.Assessment
        ? eq(captureScope.assessmentId, subject.assessmentId)
        : eq(captureScope.followUpId, subject.followUpId),
    );
}
