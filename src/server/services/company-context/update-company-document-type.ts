import { and, eq } from "drizzle-orm";
import type { CompanyDocumentType } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateCompanyDocumentTypeInput = {
  organizationId: string;
  documentId: string;
  documentType: CompanyDocumentType;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Re-label a document's type. */
export async function updateCompanyDocumentType({
  organizationId,
  documentId,
  documentType,
  database = db,
}: UpdateCompanyDocumentTypeInput): Promise<void> {
  const updated = await database
    .update(companyDocument)
    .set({ documentType })
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.organizationId, organizationId),
      ),
    )
    .returning({ id: companyDocument.id });
  if (updated.length === 0) throw new CompanyDocumentNotFoundError();
}
