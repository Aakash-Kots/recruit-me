import { SourceSyncMode } from "@/lib/enums/company-context";
import type { CompanySourceAdapter } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Adapter */
// /////////////////////////////////////////////

// Push: documents arrive through the upload actions, so there is nothing to list
// or fetch, and the sync engine skips the kind.
/** How upload sources produce documents. */
export const uploadSourceAdapter: CompanySourceAdapter = {
  mode: SourceSyncMode.Push,
};
