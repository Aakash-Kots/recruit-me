import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import { AiCollaborationWindowDigestOutcome } from "@/lib/enums/assessment-evals";
import { buildWindowDigestMessages } from "@/lib/helpers/assessment-evals/build-window-digest-messages";
import { verifySessionDigestCitations } from "@/lib/helpers/assessment-evals/verify-session-digest-citations";
import { aiCollaborationWindowDigestSchema } from "@/lib/schemas";
import type {
  AiCollaborationSessionWatermark,
  AiCollaborationWindowBounds,
  RejectedEvidenceKey,
} from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadAiCollaborationSessionWindows } from "@/server/services/assessment-evals/load-ai-collaboration-session-windows";
import { loadAiCollaborationWindow } from "@/server/services/assessment-evals/load-ai-collaboration-window";
import { storeAiCollaborationDigest } from "@/server/services/assessment-evals/store-ai-collaboration-digest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DigestAiCollaborationWindowInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  agentSessionId: string;
  watermark: AiCollaborationSessionWatermark;
  bounds: AiCollaborationWindowBounds;
  /** 1-based, among the windows the list kept. */
  windowNumber: number;
  windowCount: number;
  omittedWindowCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only the window's own rows are read; a render that no longer matches its bounds
// falls back to the whole session under the same watermark.
/** Condense one window of a session into a stored digest citing its lines, and say how it went. */
export async function digestAiCollaborationWindow({
  runId,
  attempt,
  assessmentId,
  agentSessionId,
  watermark,
  bounds,
  windowNumber,
  windowCount,
  omittedWindowCount,
  database = db,
}: DigestAiCollaborationWindowInput): Promise<AiCollaborationWindowDigestOutcome> {
  const boundedWindow = await loadAiCollaborationWindow({
    assessmentId,
    agentSessionId,
    watermark,
    bounds,
    database,
  });
  const window =
    boundedWindow ??
    (
      await loadAiCollaborationSessionWindows({
        assessmentId,
        agentSessionId,
        watermark,
        database,
      })
    ).windows.find((candidate) => candidate.key === bounds.key);
  if (window === undefined) return AiCollaborationWindowDigestOutcome.WindowNotFound;

  let retry: RejectedEvidenceKey[] | null = null;
  for (let callAttempt = 1; callAttempt <= ASSESSMENT_EVAL_CITATION_ATTEMPTS; callAttempt += 1) {
    const { messages, shownKeys } = buildWindowDigestMessages({
      window,
      windowNumber,
      windowCount,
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
        window: { key: window.key, ordinal: windowNumber - 1 },
        modelId: completion.servingModel,
        providerSlug: completion.servingProvider,
        digest: verification.digest,
        sourceCharCount: window.text.length,
        database,
      });
      return boundedWindow === null
        ? AiCollaborationWindowDigestOutcome.DigestedFromFullLoad
        : AiCollaborationWindowDigestOutcome.Digested;
    }

    retry = verification.rejected;
  }
  return AiCollaborationWindowDigestOutcome.CitationsRejected;
}
