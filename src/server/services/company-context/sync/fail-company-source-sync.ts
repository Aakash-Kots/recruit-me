import { and, eq } from "drizzle-orm";
import { COMPANY_SOURCE_SYNC_ERROR_RETRY_MS } from "@/lib/constants/company-context";
import { CompanySourceStatus } from "@/lib/enums/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailCompanySourceSyncInput = {
  sourceId: string;
  message: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded on syncing, so a late failure from a superseded chain cannot overwrite a
// run that completed or a failure already recorded.
/** Mark a sync whose retries ran out as failed, to be tried again later. */
export async function failCompanySourceSync({
  sourceId,
  message,
  database = db,
}: FailCompanySourceSyncInput): Promise<void> {
  await database
    .update(companySource)
    .set({
      status: CompanySourceStatus.Error,
      lastSyncError: message,
      nextSyncAt: new Date(Date.now() + COMPANY_SOURCE_SYNC_ERROR_RETRY_MS),
    })
    .where(
      and(eq(companySource.id, sourceId), eq(companySource.status, CompanySourceStatus.Syncing)),
    );
}
