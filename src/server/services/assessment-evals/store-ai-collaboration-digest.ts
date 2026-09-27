import { and, eq, isNull, lt } from "drizzle-orm";
import { AI_COLLABORATION_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { AiCollaborationDigestScope } from "@/lib/enums/assessment-evals";
import type { StoreAiCollaborationDigestInput } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAiCollaborationDigest } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreAiCollaborationDigestServiceInput = StoreAiCollaborationDigestInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Replaces rather than upserts, so a retried step writes the same single row;
// an earlier attempt's digests for the run are cleared as the new attempt writes.
/** Store one window or session digest for a run attempt, replacing any earlier copy of it. */
export async function storeAiCollaborationDigest({
  runId,
  attempt,
  assessmentId,
  agentSessionId,
  window,
  modelId,
  providerSlug,
  digest,
  sourceCharCount,
  database = db,
}: StoreAiCollaborationDigestServiceInput): Promise<void> {
  const scope =
    window === null ? AiCollaborationDigestScope.Session : AiCollaborationDigestScope.Window;

  await database.transaction(async (transaction) => {
    await transaction
      .delete(assessmentAiCollaborationDigest)
      .where(
        and(
          eq(assessmentAiCollaborationDigest.runId, runId),
          lt(assessmentAiCollaborationDigest.attempt, attempt),
        ),
      );
    await transaction
      .delete(assessmentAiCollaborationDigest)
      .where(
        and(
          eq(assessmentAiCollaborationDigest.runId, runId),
          eq(assessmentAiCollaborationDigest.attempt, attempt),
          eq(assessmentAiCollaborationDigest.agentSessionId, agentSessionId),
          eq(assessmentAiCollaborationDigest.scope, scope),
          window === null
            ? isNull(assessmentAiCollaborationDigest.windowKey)
            : eq(assessmentAiCollaborationDigest.windowKey, window.key),
        ),
      );
    await transaction.insert(assessmentAiCollaborationDigest).values({
      runId,
      attempt,
      assessmentId,
      agentSessionId,
      scope,
      windowKey: window?.key ?? null,
      windowOrdinal: window?.ordinal ?? null,
      promptVersion: AI_COLLABORATION_PROMPT_VERSION,
      modelId,
      providerSlug,
      digest,
      sourceCharCount,
    });
  });
}
