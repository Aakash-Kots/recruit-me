import { and, eq } from "drizzle-orm";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { resolveDocumentRevision } from "@/lib/helpers/company-context/resolve-document-revision";
import { toCompanySourceKind } from "@/lib/helpers/company-context/to-company-source-kind";
import { toCompanySourceStatus } from "@/lib/helpers/company-context/to-company-source-status";
import type { CompanyDocumentIngestOutcome } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument, companySource } from "@/server/db/schema";
import { normalizeSourceDocument } from "@/server/services/company-context/normalize-source-document";
import { readCompanySourceDocument } from "@/server/services/company-context/sources/read-company-source-document";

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

// Reading and parsing share one call because bytes cannot cross a step boundary.
// The final write is guarded on processing, so a document deleted mid-run writes nothing.
/** Read a document from its source into versioned markdown, bumping the version only when the text changed. */
export async function normalizeCompanyDocument({
  documentId,
  database = db,
}: NormalizeCompanyDocumentInput): Promise<CompanyDocumentIngestOutcome> {
  const [row] = await database
    .select({
      document: {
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
      },
      source: {
        id: companySource.id,
        organizationId: companySource.organizationId,
        kind: companySource.kind,
        config: companySource.config,
        syncCursor: companySource.syncCursor,
        status: companySource.status,
      },
    })
    .from(companyDocument)
    .innerJoin(companySource, eq(companySource.id, companyDocument.sourceId))
    .where(
      and(
        eq(companyDocument.id, documentId),
        eq(companyDocument.status, CompanyDocumentStatus.Processing),
      ),
    )
    .limit(1);
  if (row === undefined) throw new CompanyDocumentNotFoundError();
  const { document, source } = row;

  const read = await readCompanySourceDocument({
    document,
    source: {
      ...source,
      kind: toCompanySourceKind(source.kind),
      status: toCompanySourceStatus(source.status),
    },
  });
  const normalized = await normalizeSourceDocument({ document: read.document });
  const contentHash = await toSha256Hex(normalized.markdown);
  const revision = resolveDocumentRevision({
    previousContentHash: document.contentHash,
    previousVersion: document.version,
    nextContentHash: contentHash,
  });

  // A pulled document's fetched meta replaces the listing's guesses even when the text is unchanged.
  const fetchedMeta =
    read.meta === null
      ? {}
      : {
          title: read.meta.title,
          uri: read.meta.uri,
          sourceUpdatedAt: read.meta.sourceUpdatedAt,
          documentType: read.meta.documentType,
          extractFacts: read.meta.extractFacts,
        };
  const parsedAt = new Date();
  const updated = await database
    .update(companyDocument)
    .set(
      revision.isChanged
        ? {
            ...fetchedMeta,
            status: CompanyDocumentStatus.Parsed,
            parsedMarkdown: normalized.markdown,
            contentHash,
            version: revision.version,
            isTruncated: normalized.isTruncated,
            parsedAt,
          }
        : { ...fetchedMeta, status: CompanyDocumentStatus.Parsed },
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
