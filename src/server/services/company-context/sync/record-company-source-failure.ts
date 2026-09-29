import { eq } from "drizzle-orm";
import { COMPANY_SOURCE_SYNC_ERROR_RETRY_MS } from "@/lib/constants/company-context";
import { CompanySourceStatus } from "@/lib/enums/company-context";
import type { AppError } from "@/lib/errors/common";
import { CompanySourceReauthRequiredError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCompanySourceFailureInput = {
  sourceId: string;
  /** Its message is written for people and shown on the source. */
  error: AppError;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The one error-to-status mapping. The cursor is left alone, so the retry resumes
// wherever the failed run started.
/** Record a failed sync on its source: reauth waits for a repair, anything else retries later. */
export async function recordCompanySourceFailure({
  sourceId,
  error,
  database = db,
}: RecordCompanySourceFailureInput): Promise<void> {
  const isReauthRequired = error instanceof CompanySourceReauthRequiredError;
  await database
    .update(companySource)
    .set({
      status: isReauthRequired ? CompanySourceStatus.ReauthRequired : CompanySourceStatus.Error,
      lastSyncError: error.message,
      nextSyncAt: isReauthRequired
        ? null
        : new Date(Date.now() + COMPANY_SOURCE_SYNC_ERROR_RETRY_MS),
    })
    .where(eq(companySource.id, sourceId));
}
