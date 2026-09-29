import { and, eq, isNotNull } from "drizzle-orm";
import { CompanySourceNotFoundError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument, companySource } from "@/server/db/schema";
import { removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteCompanySourceInput = {
  organizationId: string;
  sourceId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The documents go by cascade, so their keys are read first. A deleted upload
// source is re-created by the next upload.
/** Delete a source, all its documents and their stored files. */
export async function deleteCompanySource({
  organizationId,
  sourceId,
  database = db,
}: DeleteCompanySourceInput): Promise<void> {
  const storageKeys = await database.transaction(async (transaction) => {
    const documents = await transaction
      .select({ storageKey: companyDocument.storageKey })
      .from(companyDocument)
      .where(
        and(
          eq(companyDocument.sourceId, sourceId),
          eq(companyDocument.organizationId, organizationId),
          isNotNull(companyDocument.storageKey),
        ),
      );
    const deleted = await transaction
      .delete(companySource)
      .where(
        and(
          eq(companySource.id, sourceId),
          eq(companySource.organizationId, organizationId),
        ),
      )
      .returning({ id: companySource.id });
    if (deleted.length === 0) throw new CompanySourceNotFoundError();
    return documents.flatMap((document) =>
      document.storageKey === null ? [] : [document.storageKey],
    );
  });

  try {
    await removeObjects(storageKeys);
  } catch (error) {
    console.error(
      `[company-context] stored files for source ${sourceId} were not removed:`,
      error,
    );
  }
}
