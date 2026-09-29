import { and, eq, inArray } from "drizzle-orm";
import { COMPANY_DOCUMENT_INGEST_ERROR_LIMIT } from "@/lib/constants/company-context";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetCompanyDocumentStatusInput = {
  documentId: string;
  status: CompanyDocumentStatus;
  ingestError?: string;
  /** Guards the transition; the update is a no-op if the row moved on. */
  expectedCurrentStatuses: readonly CompanyDocumentStatus[];
  /** Also guards the transition, so a run for an older version cannot touch a newer one. */
  version?: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A run that cannot enter processing has lost its document, so it throws; any other
// guarded miss is a harmless no-op. Errors are truncated as parser messages can quote contents.
/** Move a document's ingest status from an expected prior status, reporting whether it moved. */
export async function setCompanyDocumentStatus({
  documentId,
  status,
  ingestError,
  expectedCurrentStatuses,
  version,
  database = db,
}: SetCompanyDocumentStatusInput): Promise<boolean> {
  const updated = await database
    .update(companyDocument)
    .set({
      status,
      ingestError: ingestError?.slice(0, COMPANY_DOCUMENT_INGEST_ERROR_LIMIT) ?? null,
      ...(status === CompanyDocumentStatus.Processing
        ? { ingestStartedAt: new Date() }
        : {}),
    })
    .where(
      and(
        eq(companyDocument.id, documentId),
        inArray(companyDocument.status, [...expectedCurrentStatuses]),
        version === undefined ? undefined : eq(companyDocument.version, version),
      ),
    )
    .returning({ id: companyDocument.id });

  if (updated.length === 0 && status === CompanyDocumentStatus.Processing) {
    throw new CompanyDocumentNotFoundError();
  }
  return updated.length > 0;
}
