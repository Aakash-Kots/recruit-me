import { eq } from "drizzle-orm";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp, captureScope } from "@/server/db/schema";
import { sendCaptureScopeAppended } from "@/server/services/capture/send-capture-scope-appended";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendAttemptCaptureScopeAppendedInput = {
  assessmentId: string;
  scopeKind: CaptureScopeKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An attempt has at most one follow-up, so its scope is found through the attempt;
// an attempt from before scopes existed has none and enqueues nothing. Runs after
// the caller's write, so a failed lookup is logged rather than thrown.
/** Enqueue the projection of an attempt's work-session or follow-up capture scope. */
export async function sendAttemptCaptureScopeAppended({
  assessmentId,
  scopeKind,
  database = db,
}: SendAttemptCaptureScopeAppendedInput): Promise<void> {
  try {
    const [scope] =
      scopeKind === CaptureScopeKind.Assessment
        ? await database
            .select({ id: captureScope.id })
            .from(captureScope)
            .where(eq(captureScope.assessmentId, assessmentId))
            .limit(1)
        : await database
            .select({ id: captureScope.id })
            .from(captureScope)
            .innerJoin(
              assessmentFollowUp,
              eq(assessmentFollowUp.id, captureScope.followUpId),
            )
            .where(eq(assessmentFollowUp.assessmentId, assessmentId))
            .limit(1);
    if (scope) await sendCaptureScopeAppended({ scopeId: scope.id });
  } catch (error) {
    console.error("Failed to resolve capture scope for projection", {
      assessmentId,
      scopeKind,
      error,
    });
  }
}
