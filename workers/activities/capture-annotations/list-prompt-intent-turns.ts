import { listPromptIntentTurns } from "@/server/services/capture-annotations/list-prompt-intent-turns";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPromptIntentTurnsActivityInput = {
  sessionRecordId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** The ids of the turns a session record's intent run labels. */
export async function executeListPromptIntentTurnsActivity(
  input: ListPromptIntentTurnsActivityInput,
): Promise<string[]> {
  try {
    return await listPromptIntentTurns(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
