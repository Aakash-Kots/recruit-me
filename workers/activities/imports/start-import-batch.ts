import { startImportBatch } from "@/server/services/imports/start-import-batch";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartImportBatchActivityInput = {
  batchId: string;
};

type StartImportBatchActivityResult = {
  isSearchableOnImport: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Mark an import batch running and read the searchability flag its items should carry. */
export async function executeStartImportBatchActivity(
  input: StartImportBatchActivityInput,
): Promise<StartImportBatchActivityResult> {
  try {
    return await startImportBatch(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
