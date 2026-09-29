import { COMPANY_SOURCE_SCHEDULE_BATCH_SIZE } from "@/lib/constants/company-context";
import type { ClaimedCompanySource } from "@/lib/types/company-context";
import { claimDueCompanySources } from "@/server/services/company-context/sync/claim-due-company-sources";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Lease one batch of the sources whose sync is due. */
export async function executeClaimDueCompanySourcesActivity(): Promise<ClaimedCompanySource[]> {
  try {
    return await claimDueCompanySources({
      limit: COMPANY_SOURCE_SCHEDULE_BATCH_SIZE,
      now: new Date(),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
