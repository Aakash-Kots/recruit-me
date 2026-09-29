import { and, eq } from "drizzle-orm";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument } from "@/server/db/schema";
import { removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteCompanyDocumentInput = {
  organizationId: string;
  documentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Rows go first: a storage failure then leaves an orphaned object under the org
// prefix rather than a row pointing at nothing, and the delete has still happened.
/** Delete one document, its stored file and (by cascade) everything derived from it. */
export async function deleteCompanyDocument({
  organizationId,
  documentId,
  database = db,
}: DeleteCompanyDocumentInput): Promise<void> {
  const [deleted] = await database
    .delete(companyDocument)
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.organizationId, organizationId),
      ),
    )
    .returning({ storageKey: companyDocument.storageKey });
  if (deleted === undefined) throw new CompanyDocumentNotFoundError();
  if (deleted.storageKey === null) return;

  try {
    await removeObjects([deleted.storageKey]);
  } catch (error) {
    console.error(
      `[company-context] stored file for document ${documentId} was not removed:`,
      error,
    );
  }
}
