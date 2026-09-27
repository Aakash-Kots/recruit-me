import { and, asc, eq } from "drizzle-orm";
import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import { AiCollaborationDigestScope } from "@/lib/enums/assessment-evals";
import { buildSessionRollupMessages } from "@/lib/helpers/assessment-evals/build-session-rollup-messages";
import { verifySessionDigestCitations } from "@/lib/helpers/assessment-evals/verify-session-digest-citations";
import { aiCollaborationSessionDigestSchema } from "@/lib/schemas";
import type { RejectedEvidenceKey } from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAiCollaborationDigest } from "@/server/db/schema";
import { storeAiCollaborationDigest } from "@/server/services/assessment-evals/store-ai-collaboration-digest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollUpAiCollaborationSessionInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  agentSessionId: string;
  /** Every window the session was split into, digested or not, including those past the cap. */
  totalWindowCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A lone window digest already is the session's digest, so it is copied without
// a model call. Otherwise the rollup may cite only keys its windows verified.
/** Merge a session's stored window digests into one stored session digest; false when none could be kept. */
export async function rollUpAiCollaborationSession({
  runId,
  attempt,
  assessmentId,
  agentSessionId,
  totalWindowCount,
  database = db,
}: RollUpAiCollaborationSessionInput): Promise<boolean> {
  const windowRows = await database
    .select({
      digest: assessmentAiCollaborationDigest.digest,
      modelId: assessmentAiCollaborationDigest.modelId,
      providerSlug: assessmentAiCollaborationDigest.providerSlug,
    })
    .from(assessmentAiCollaborationDigest)
    .where(
      and(
        eq(assessmentAiCollaborationDigest.runId, runId),
        eq(assessmentAiCollaborationDigest.attempt, attempt),
        eq(assessmentAiCollaborationDigest.agentSessionId, agentSessionId),
        eq(assessmentAiCollaborationDigest.scope, AiCollaborationDigestScope.Window),
      ),
    )
    .orderBy(asc(assessmentAiCollaborationDigest.windowOrdinal));

  const [firstRow] = windowRows;
  if (firstRow === undefined) return false;
  const windowDigests = windowRows.map((row) => row.digest);
  const sourceCharCount = JSON.stringify(windowDigests).length;
  const stored = {
    runId,
    attempt,
    assessmentId,
    agentSessionId,
    window: null,
    sourceCharCount,
    database,
  };

  if (windowRows.length === 1) {
    await storeAiCollaborationDigest({
      ...stored,
      modelId: firstRow.modelId,
      providerSlug: firstRow.providerSlug,
      digest: firstRow.digest,
    });
    return true;
  }

  let retry: RejectedEvidenceKey[] | null = null;
  for (let callAttempt = 1; callAttempt <= ASSESSMENT_EVAL_CITATION_ATTEMPTS; callAttempt += 1) {
    const { messages, shownKeys } = buildSessionRollupMessages({
      windowDigests,
      missingWindowCount: totalWindowCount - windowRows.length,
      retry,
    });
    const completion = await createStructuredCompletion({
      model: MODEL_ASSESSMENT_EVAL,
      schema: aiCollaborationSessionDigestSchema,
      schemaName: "ai_collaboration_session_digest",
      stage: LlmCallStage.AssessmentEval,
      reasoningEffort: ASSESSMENT_EVAL_REASONING_EFFORT,
      timeoutMs: ASSESSMENT_EVAL_TIMEOUT_MS,
      messages,
    });

    const verification = verifySessionDigestCitations({
      digest: completion.data,
      shownKeys,
    });
    const isEveryItemDropped =
      verification.itemCount > 0 &&
      verification.droppedItemCount === verification.itemCount;
    if (!isEveryItemDropped) {
      await storeAiCollaborationDigest({
        ...stored,
        modelId: completion.servingModel,
        providerSlug: completion.servingProvider,
        digest: verification.digest,
      });
      return true;
    }

    retry = verification.rejected;
  }
  return false;
}
