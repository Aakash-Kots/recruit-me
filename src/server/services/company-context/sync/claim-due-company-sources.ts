import { and, asc, inArray, lte, ne } from "drizzle-orm";
import { COMPANY_SOURCE_SYNC_LEASE_MS } from "@/lib/constants/company-context";
import { CompanySourceStatus } from "@/lib/enums/company-context";
import type { ClaimedCompanySource } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimDueCompanySourcesInput = {
  limit: number;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Push sources never have a nextSyncAt, so no kind filter is needed. A syncing source
// whose lease ran out is due again, which is how a chain the platform lost resumes.
/** Lease the sources whose sync is due, skipping rows another tick already holds. */
export async function claimDueCompanySources({
  limit,
  now,
  database = db,
}: ClaimDueCompanySourcesInput): Promise<ClaimedCompanySource[]> {
  const leaseUntil = new Date(now.getTime() + COMPANY_SOURCE_SYNC_LEASE_MS);
  return database.transaction(async (transaction) => {
    const due = await transaction
      .select({ id: companySource.id, organizationId: companySource.organizationId })
      .from(companySource)
      .where(
        and(
          lte(companySource.nextSyncAt, now),
          ne(companySource.status, CompanySourceStatus.ReauthRequired),
        ),
      )
      .orderBy(asc(companySource.nextSyncAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];

    await transaction
      .update(companySource)
      .set({ status: CompanySourceStatus.Syncing, nextSyncAt: leaseUntil })
      .where(
        inArray(
          companySource.id,
          due.map((source) => source.id),
        ),
      );
    return due.map((source) => ({
      sourceId: source.id,
      organizationId: source.organizationId,
      leaseUntilMs: leaseUntil.getTime(),
    }));
  });
}
