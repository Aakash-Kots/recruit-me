import type { SyncCompanySourcePageResult } from "@/lib/types/company-context";
import { syncCompanySourcePage } from "@/server/services/company-context/sync/sync-company-source-page";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncCompanySourcePageActivityInput = {
  sourceId: string;
  expectedCursorVersion: number | null;
  syncRunId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Listing, writing and advancing share one step, so neither the page's refs nor the
// cursor ever becomes step output; only counts do.
/** Sync one bounded page of a pull source. */
export async function executeSyncCompanySourcePageActivity(
  input: SyncCompanySourcePageActivityInput,
): Promise<SyncCompanySourcePageResult> {
  try {
    return await syncCompanySourcePage(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
