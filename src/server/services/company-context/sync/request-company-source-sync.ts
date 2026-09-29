import { and, eq, isNull, lte, ne, or } from "drizzle-orm";
import { COMPANY_SOURCE_SYNC_LEASE_MS } from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_SOURCE_SYNC } from "@/lib/constants/inngest-events";
import { CompanySourceStatus, SourceSyncMode } from "@/lib/enums/company-context";
import {
  CompanySourceNotFoundError,
  CompanySourceNotSyncableError,
  CompanySourceReauthRequiredError,
} from "@/lib/errors/company-context";
import { toCompanySourceKind } from "@/lib/helpers/company-context/to-company-source-kind";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";
import { inngest } from "@/server/inngest";
import { COMPANY_SOURCE_ADAPTERS } from "@/server/services/company-context/sources/company-source-adapters";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RequestCompanySourceSyncInput = {
  organizationId: string;
  sourceId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Taking the lease is a guarded update, so a second click while a chain holds it is a
// no-op; the send id carries the lease, so a retried request sends one event.
/** Start a sync of one pull source now, unless one is already running. */
export async function requestCompanySourceSync({
  organizationId,
  sourceId,
  database = db,
}: RequestCompanySourceSyncInput): Promise<void> {
  const [source] = await database
    .select({ kind: companySource.kind, status: companySource.status })
    .from(companySource)
    .where(and(eq(companySource.id, sourceId), eq(companySource.organizationId, organizationId)))
    .limit(1);
  if (source === undefined) throw new CompanySourceNotFoundError();
  if (COMPANY_SOURCE_ADAPTERS[toCompanySourceKind(source.kind)].mode === SourceSyncMode.Push) {
    throw new CompanySourceNotSyncableError();
  }
  if (source.status === CompanySourceStatus.ReauthRequired) {
    throw new CompanySourceReauthRequiredError();
  }

  const now = new Date();
  const leaseUntil = new Date(now.getTime() + COMPANY_SOURCE_SYNC_LEASE_MS);
  const leased = await database
    .update(companySource)
    .set({ status: CompanySourceStatus.Syncing, nextSyncAt: leaseUntil })
    .where(
      and(
        eq(companySource.id, sourceId),
        or(
          ne(companySource.status, CompanySourceStatus.Syncing),
          isNull(companySource.nextSyncAt),
          lte(companySource.nextSyncAt, now),
        ),
      ),
    )
    .returning({ id: companySource.id });
  if (leased.length === 0) return;

  await inngest.send({
    id: `company-source-sync-${sourceId}-lease-${leaseUntil.getTime()}`,
    name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
    data: { sourceId, organizationId, expectedCursorVersion: null },
  });
}
