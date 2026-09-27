import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import { buildWindowDigestMessages } from "@/lib/helpers/assessment-evals/build-window-digest-messages";
import { verifySessionDigestCitations } from "@/lib/helpers/assessment-evals/verify-session-digest-citations";
import { aiCollaborationWindowDigestSchema } from "@/lib/schemas";
import type { RejectedEvidenceKey } from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadAiCollaborationSessionWindows } from "@/server/services/assessment-evals/load-ai-collaboration-session-windows";
import { storeAiCollaborationDigest } from "@/server/services/assessment-evals/store-ai-collaboration-digest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DigestAiCollaborationWindowInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  agentSessionId: string;
  windowKey: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The windows are re-rendered here rather than passed in, so no session text
// enters run state. Citations are checked against this window's lines only; a
// digest whose every item lost its citations earns one retry naming them.
/** Condense one window of a session into a stored digest citing its lines; false when none could be kept. */
export async function digestAiCollaborationWindow({
  runId,
  attempt,
  assessmentId,
  agentSessionId,
  windowKey,
  database = db,
}: DigestAiCollaborationWindowInput): Promise<boolean> {
  const { windows, omittedWindowCount } = await loadAiCollaborationSessionWindows({
    assessmentId,
    agentSessionId,
    database,
  });
  const ordinal = windows.findIndex((window) => window.key === windowKey);
  const window = windows[ordinal];
  if (window === undefined) return false;

  let retry: RejectedEvidenceKey[] | null = null;
  for (let callAttempt = 1; callAttempt <= ASSESSMENT_EVAL_CITATION_ATTEMPTS; callAttempt += 1) {
    const { messages, shownKeys } = buildWindowDigestMessages({
      window,
      windowNumber: ordinal + 1,
      windowCount: windows.length,
      omittedWindowCount,
      retry,
    });
    const completion = await createStructuredCompletion({
      model: MODEL_ASSESSMENT_EVAL,
      schema: aiCollaborationWindowDigestSchema,
      schemaName: "ai_collaboration_window_digest",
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
        runId,
        attempt,
        assessmentId,
        agentSessionId,
        window: { key: window.key, ordinal },
        modelId: completion.servingModel,
        providerSlug: completion.servingProvider,
        digest: verification.digest,
        sourceCharCount: window.text.length,
        database,
      });
      return true;
    }

    retry = verification.rejected;
  }
  return false;
}
