import { count, eq } from "drizzle-orm";
import {
  COMPANY_CONTEXT_STORAGE_PREFIX,
  COMPANY_DOCUMENT_MAX_BYTES,
  COMPANY_DOCUMENT_MAX_MEGABYTES,
  COMPANY_DOCUMENT_MAX_PER_ORGANIZATION,
} from "@/lib/constants/company-context";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import {
  CompanyDocumentLimitError,
  CompanyDocumentTooLargeError,
} from "@/lib/errors/company-context";
import { resolveCompanyDocumentFormat } from "@/lib/helpers/company-context/resolve-company-document-format";
import type { CompanyDocumentUploadTicket } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument, companySource } from "@/server/db/schema";
import { ensureUploadSource } from "@/server/services/company-context/ensure-upload-source";
import { createSignedUploadUrl } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateCompanyDocumentUploadInput = {
  organizationId: string;
  userId: string;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Validate a declared upload, reserve its document row and sign a PUT URL. The
 * row starts pending and only counts as context once its upload is confirmed.
 */
export async function createCompanyDocumentUpload({
  organizationId,
  userId,
  originalFilename,
  contentType,
  byteSize,
  database = db,
}: CreateCompanyDocumentUploadInput): Promise<CompanyDocumentUploadTicket> {
  const resolved = resolveCompanyDocumentFormat({ contentType, originalFilename });
  if (byteSize > COMPANY_DOCUMENT_MAX_BYTES) {
    throw new CompanyDocumentTooLargeError(
      `Documents must be under ${COMPANY_DOCUMENT_MAX_MEGABYTES} MB`,
    );
  }

  // The key is built entirely from server-side values. Deriving any part of it
  // from the uploaded filename would let a crafted name steer the write.
  const documentId = crypto.randomUUID();
  const storageKey = `${COMPANY_CONTEXT_STORAGE_PREFIX}/${organizationId}/${documentId}.${resolved.extension}`;

  await database.transaction(async (transaction) => {
    const sourceId = await ensureUploadSource({
      organizationId,
      userId,
      database: transaction,
    });
    // Locking the upload source serializes a workspace's concurrent uploads, so
    // parallel requests cannot all read a count just under the limit.
    await transaction
      .select({ id: companySource.id })
      .from(companySource)
      .where(eq(companySource.id, sourceId))
      .for("update");

    const [documents] = await transaction
      .select({ total: count() })
      .from(companyDocument)
      .where(eq(companyDocument.organizationId, organizationId));
    if ((documents?.total ?? 0) >= COMPANY_DOCUMENT_MAX_PER_ORGANIZATION) {
      throw new CompanyDocumentLimitError(
        `A workspace can hold up to ${COMPANY_DOCUMENT_MAX_PER_ORGANIZATION} documents`,
      );
    }

    const extensionStart = originalFilename.lastIndexOf(".");
    await transaction.insert(companyDocument).values({
      id: documentId,
      organizationId,
      sourceId,
      externalId: documentId,
      title:
        extensionStart > 0
          ? originalFilename.slice(0, extensionStart)
          : originalFilename,
      originalFilename,
      contentType: resolved.contentType,
      byteSize,
      storageKey,
      documentType: CompanyDocumentType.Other,
      sourceUpdatedAt: new Date(),
      createdByUserId: userId,
    });
  });

  const signed = await createSignedUploadUrl(storageKey);
  return { documentId, uploadUrl: signed.uploadUrl };
}
