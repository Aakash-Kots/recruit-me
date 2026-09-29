import { and, eq } from "drizzle-orm";
import { CompanySourceKind } from "@/lib/enums/company-context";
import { CompanySourceNotFoundError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureUploadSourceInput = {
  organizationId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Insert-then-select against the partial unique index, so two concurrent first
// uploads converge on one row instead of racing a find-or-create.
/** The workspace's single upload source, created on first use. */
export async function ensureUploadSource({
  organizationId,
  userId,
  database = db,
}: EnsureUploadSourceInput): Promise<string> {
  await database
    .insert(companySource)
    .values({
      organizationId,
      kind: CompanySourceKind.Upload,
      config: { kind: CompanySourceKind.Upload },
      createdByUserId: userId,
    })
    .onConflictDoNothing();

  const [source] = await database
    .select({ id: companySource.id })
    .from(companySource)
    .where(
      and(
        eq(companySource.organizationId, organizationId),
        eq(companySource.kind, CompanySourceKind.Upload),
      ),
    )
    .limit(1);
  if (source === undefined) throw new CompanySourceNotFoundError();
  return source.id;
}
