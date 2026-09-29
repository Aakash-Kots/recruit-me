import { failCompanySourceSync } from "@/server/services/company-context/sync/fail-company-source-sync";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailCompanySourceSyncActivityInput = {
  sourceId: string;
  message: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Record a sync whose retries ran out on its source. */
export async function executeFailCompanySourceSyncActivity(
  input: FailCompanySourceSyncActivityInput,
): Promise<void> {
  try {
    await failCompanySourceSync(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
