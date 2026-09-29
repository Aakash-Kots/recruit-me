import { and, eq } from "drizzle-orm";
import {
  CompanyDocumentStatus,
  SourceDocumentFormat,
} from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { resolveDocumentRevision } from "@/lib/helpers/company-context/resolve-document-revision";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import type { CompanyDocumentIngestOutcome } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument } from "@/server/db/schema";
import { normalizeSourceDocument } from "@/server/services/company-context/normalize-source-document";
import { downloadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NormalizeCompanyDocumentInput = {
  documentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Download and parse share one call because bytes cannot cross a step boundary.
// The final write is guarded on processing, so a document deleted mid-run writes nothing.
/** Read a stored document into versioned markdown, bumping the version only when the text changed. */
export async function normalizeCompanyDocument({
  documentId,
  database = db,
}: NormalizeCompanyDocumentInput): Promise<CompanyDocumentIngestOutcome> {
  const [document] = await database
    .select({
      title: companyDocument.title,
      uri: companyDocument.uri,
      originalFilename: companyDocument.originalFilename,
      contentType: companyDocument.contentType,
      storageKey: companyDocument.storageKey,
      contentHash: companyDocument.contentHash,
      version: companyDocument.version,
      externalId: companyDocument.externalId,
      documentType: companyDocument.documentType,
      extractFacts: companyDocument.extractFacts,
      sourceUpdatedAt: companyDocument.sourceUpdatedAt,
    })
    .from(companyDocument)
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.status, CompanyDocumentStatus.Processing),
      ),
    )
    .limit(1);
  if (
    document === undefined ||
    document.storageKey === null ||
    document.contentType === null
  ) {
    throw new CompanyDocumentNotFoundError();
  }

  const normalized = await normalizeSourceDocument({
    document: {
      format: SourceDocumentFormat.File,
      bytes: await downloadObject(document.storageKey),
      mimeType: document.contentType,
      externalId: document.externalId,
      title: document.originalFilename ?? document.title,
      uri: document.uri,
      sourceUpdatedAt: document.sourceUpdatedAt,
      documentType: toCompanyDocumentType(document.documentType),
      extractFacts: document.extractFacts,
    },
  });
  const contentHash = await toSha256Hex(normalized.markdown);
  const revision = resolveDocumentRevision({
    previousContentHash: document.contentHash,
    previousVersion: document.version,
    nextContentHash: contentHash,
  });

  const parsedAt = new Date();
  const updated = await database
    .update(companyDocument)
    .set(
      revision.isChanged
        ? {
            status: CompanyDocumentStatus.Parsed,
            parsedMarkdown: normalized.markdown,
            contentHash,
            version: revision.version,
            isTruncated: normalized.isTruncated,
            parsedAt,
          }
        : { status: CompanyDocumentStatus.Parsed },
    )
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.status, CompanyDocumentStatus.Processing),
      ),
    )
    .returning({ id: companyDocument.id });
  if (updated.length === 0) throw new CompanyDocumentNotFoundError();

  return {
    isChanged: revision.isChanged,
    version: revision.version,
    characterCount: normalized.characterCount,
  };
}
