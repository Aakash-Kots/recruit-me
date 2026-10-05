import { listPromptIntentItems } from "@/lib/helpers/capture-annotations/list-prompt-intent-items";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPromptIntentTurnsInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The ids of the turns whose prompts a session record's intent run labels, in record order. */
export async function listPromptIntentTurns({
  sessionRecordId,
  database = db,
}: ListPromptIntentTurnsInput): Promise<string[]> {
  const { record } = await loadSessionRecord({ sessionRecordId, database });
  return listPromptIntentItems(record).map(({ turnId }) => turnId);
}
