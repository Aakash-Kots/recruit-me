import { MODEL_CAPTURE_ANNOTATION } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { buildPromptIntentMessages } from "@/lib/helpers/capture-annotations/build-prompt-intent-messages";
import { listPromptIntentItems } from "@/lib/helpers/capture-annotations/list-prompt-intent-items";
import { toPromptIntentItem } from "@/lib/helpers/capture-annotations/to-prompt-intent-item";
import { verifyPromptIntentLabels } from "@/lib/helpers/capture-annotations/verify-prompt-intent-labels";
import { promptIntentBatchSchema } from "@/lib/schemas";
import type { PromptIntentBatchResult } from "@/lib/types/capture-annotations";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LabelPromptIntentBatchInput = {
  sessionRecordId: string;
  turnIds: readonly string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Verified here, while the prompt texts are loaded, so only labels and quotes
// cross into step history.
/** Label what each of a batch of a record's prompts asks for, keeping only quotes found in the prompt. */
export async function labelPromptIntentBatch({
  sessionRecordId,
  turnIds,
  database = db,
}: LabelPromptIntentBatchInput): Promise<PromptIntentBatchResult> {
  const { scopeId, record } = await loadSessionRecord({
    sessionRecordId,
    database,
  });
  const wantedTurnIds = new Set(turnIds);
  const refs = listPromptIntentItems(record).filter(({ turnId }) =>
    wantedTurnIds.has(turnId),
  );
  const bodies = await loadCaptureBodies({
    scopeId,
    sha256s: refs.flatMap(({ promptSha256, previousReplySha256 }) =>
      previousReplySha256 === null
        ? [promptSha256]
        : [promptSha256, previousReplySha256],
    ),
    database,
  });
  const items = refs.map((ref) => toPromptIntentItem({ ref, bodies }));

  const completion = await createStructuredCompletion({
    model: MODEL_CAPTURE_ANNOTATION,
    schema: promptIntentBatchSchema,
    schemaName: "prompt_intent_batch",
    stage: LlmCallStage.CaptureAnnotation,
    reasoningEffort: ReasoningEffort.Low,
    messages: buildPromptIntentMessages(items),
  });
  return {
    labels: verifyPromptIntentLabels({
      items,
      labels: completion.data.labels,
    }),
    servingModel: completion.servingModel,
  };
}
