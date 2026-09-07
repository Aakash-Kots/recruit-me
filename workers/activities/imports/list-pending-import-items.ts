import type { PendingImportItem } from "@/lib/types/imports";
import { listPendingImportItems } from "@/server/services/imports/list-pending-import-items";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingImportItemsActivityInput = {
  batchId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List a batch's still-pending items, for the fan-out to slice and process. */
export async function executeListPendingImportItemsActivity(
  input: ListPendingImportItemsActivityInput,
): Promise<PendingImportItem[]> {
  try {
    return await listPendingImportItems(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
