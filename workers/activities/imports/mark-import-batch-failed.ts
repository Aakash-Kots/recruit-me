import { markImportBatchFailed } from "@/server/services/imports/mark-import-batch-failed";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkImportBatchFailedActivityInput = {
  batchId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Mark a still-running batch Failed, scoped so a completed run is left alone. */
export async function executeMarkImportBatchFailedActivity(
  input: MarkImportBatchFailedActivityInput,
): Promise<void> {
  try {
    await markImportBatchFailed(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
