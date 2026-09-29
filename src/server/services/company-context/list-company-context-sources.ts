import { and, asc, count, desc, eq } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { toCompanyDocumentStatus } from "@/lib/helpers/company-context/to-company-document-status";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import { toCompanySourceKind } from "@/lib/helpers/company-context/to-company-source-kind";
import { toCompanySourceStatus } from "@/lib/helpers/company-context/to-company-source-status";
import type { CompanySourceSummary } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  companyChunk,
  companyDocument,
  companySource,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCompanyContextSourcesInput = {
  organizationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// parsedMarkdown is never selected: a list of hundreds of documents must not
// drag megabytes of text through every settings render.
/** A workspace's sources, oldest first, each with its documents newest first. */
export async function listCompanyContextSources({
  organizationId,
  database = db,
}: ListCompanyContextSourcesInput): Promise<CompanySourceSummary[]> {
  const chunkCounts = database
    .select({
      documentId: companyChunk.documentId,
      chunkCount: count().as("chunk_count"),
    })
    .from(companyChunk)
    .where(
      and(
        eq(companyChunk.organizationId, organizationId),
        eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
      ),
    )
    .groupBy(companyChunk.documentId)
    .as("chunk_counts");

  const [sources, documents] = await Promise.all([
    database
      .select({
        id: companySource.id,
        kind: companySource.kind,
        status: companySource.status,
        config: companySource.config,
        lastSyncedAt: companySource.lastSyncedAt,
        lastSyncError: companySource.lastSyncError,
        nextSyncAt: companySource.nextSyncAt,
      })
      .from(companySource)
      .where(eq(companySource.organizationId, organizationId))
      .orderBy(asc(companySource.createdAt)),
    database
      .select({
        id: companyDocument.id,
        sourceId: companyDocument.sourceId,
        title: companyDocument.title,
        originalFilename: companyDocument.originalFilename,
        status: companyDocument.status,
        documentType: companyDocument.documentType,
        byteSize: companyDocument.byteSize,
        version: companyDocument.version,
        isTruncated: companyDocument.isTruncated,
        createdAt: companyDocument.createdAt,
        parsedAt: companyDocument.parsedAt,
        chunkCount: chunkCounts.chunkCount,
      })
      .from(companyDocument)
      .leftJoin(chunkCounts, eq(chunkCounts.documentId, companyDocument.id))
      .where(eq(companyDocument.organizationId, organizationId))
      .orderBy(desc(companyDocument.createdAt)),
  ]);

  return sources.map((source) => ({
    id: source.id,
    kind: toCompanySourceKind(source.kind),
    status: toCompanySourceStatus(source.status),
    config: source.config,
    lastSyncedAt: source.lastSyncedAt,
    lastSyncError: source.lastSyncError,
    nextSyncAt: source.nextSyncAt,
    documents: documents
      .filter((document) => document.sourceId === source.id)
      .map(({ sourceId: _sourceId, ...document }) => ({
        ...document,
        status: toCompanyDocumentStatus(document.status),
        documentType: toCompanyDocumentType(document.documentType),
        chunkCount: document.chunkCount ?? 0,
      })),
  }));
}
