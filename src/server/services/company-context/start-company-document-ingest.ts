import { and, eq } from "drizzle-orm";
import { COMPANY_DOCUMENT_MAX_BYTES } from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_DOCUMENT_INGEST } from "@/lib/constants/inngest-events";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import {
  CompanyDocumentNotFoundError,
  CompanyDocumentUploadIncompleteError,
} from "@/lib/errors/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument } from "@/server/db/schema";
import { inngest } from "@/server/inngest";
import { getObjectByteSize } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCompanyDocumentIngestInput = {
  organizationId: string;
  documentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Verify the uploaded object really landed at its declared size, then queue
 * ingest. Size is re-read from storage because the browser declared the original.
 */
export async function startCompanyDocumentIngest({
  organizationId,
  documentId,
  database = db,
}: StartCompanyDocumentIngestInput): Promise<void> {
  const [document] = await database
    .select({
      sourceId: companyDocument.sourceId,
      storageKey: companyDocument.storageKey,
      byteSize: companyDocument.byteSize,
    })
    .from(companyDocument)
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.organizationId, organizationId),
        eq(companyDocument.status, CompanyDocumentStatus.Pending),
      ),
    )
    .limit(1);
  if (document === undefined || document.storageKey === null) {
    throw new CompanyDocumentNotFoundError();
  }

  const storedByteSize = await getObjectByteSize(document.storageKey);
  if (
    storedByteSize !== document.byteSize ||
    storedByteSize > COMPANY_DOCUMENT_MAX_BYTES
  ) {
    throw new CompanyDocumentUploadIncompleteError(
      `Uploaded ${storedByteSize} bytes for company document ${documentId}, expected ${document.byteSize}`,
    );
  }

  // Keyed on the document, so a double-clicked confirm enqueues one ingest.
  await inngest.send({
    id: `company-document-ingest-${documentId}`,
    name: INNGEST_EVENT_COMPANY_DOCUMENT_INGEST,
    data: { organizationId, sourceId: document.sourceId, documentId },
  });
}
