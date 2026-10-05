import type { PromptIntentBatchResult } from "@/lib/types/capture-annotations";
import { labelPromptIntentBatch } from "@/server/services/capture-annotations/label-prompt-intent-batch";
import { toInngestError } from "../session-record/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LabelPromptIntentBatchActivityInput = {
  sessionRecordId: string;
  turnIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Label one batch of a session record's prompts. */
export async function executeLabelPromptIntentBatchActivity(
  input: LabelPromptIntentBatchActivityInput,
): Promise<PromptIntentBatchResult> {
  try {
    return await labelPromptIntentBatch(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
