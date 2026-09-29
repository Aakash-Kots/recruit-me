import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { buildCompanyChunkBreadcrumb } from "@/lib/helpers/company-context/build-company-chunk-breadcrumb";
import { buildCompanyChunkFingerprint } from "@/lib/helpers/company-context/build-company-chunk-fingerprint";
import { splitMarkdownIntoChunks } from "@/lib/helpers/company-context/split-markdown-into-chunks";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import type { CompanyChunkRebuildCounts } from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyChunk, companyDocument } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RebuildCompanyDocumentChunksInput = {
  documentId: string;
  version: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_REBUILD: CompanyChunkRebuildCounts = {
  chunkCount: 0,
  reusedContextCount: 0,
  prunedCount: 0,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reuse is keyed on the fingerprint, not the ordinal: a section inserted near the
// top shifts every later ordinal, and the shifted chunks still find their lines.
/** Split a document and upsert its chunks, reusing situating lines whose fingerprint still matches. */
export async function rebuildCompanyDocumentChunks({
  documentId,
  version,
  database = db,
}: RebuildCompanyDocumentChunksInput): Promise<CompanyChunkRebuildCounts> {
  const [document] = await database
    .select({
      organizationId: companyDocument.organizationId,
      title: companyDocument.title,
      documentType: companyDocument.documentType,
      parsedMarkdown: companyDocument.parsedMarkdown,
      version: companyDocument.version,
    })
    .from(companyDocument)
    .where(eq(companyDocument.id, documentId));

  if (document === undefined) throw new CompanyDocumentNotFoundError();
  // A newer ingest owns the document now, and its own index run will rebuild it.
  if (document.version !== version) return EMPTY_REBUILD;

  const documentType = toCompanyDocumentType(document.documentType);
  const chunks = splitMarkdownIntoChunks(document.parsedMarkdown ?? "");
  const fingerprints = await Promise.all(
    chunks.map((chunk) =>
      buildCompanyChunkFingerprint({
        title: document.title,
        documentType,
        headingPath: chunk.headingPath,
        content: chunk.content,
      }),
    ),
  );

  const existing = await database
    .select({
      sourceFingerprint: companyChunk.sourceFingerprint,
      contextPrefix: companyChunk.contextPrefix,
    })
    .from(companyChunk)
    .where(
      and(
        eq(companyChunk.documentId, documentId),
        eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        isNotNull(companyChunk.sourceFingerprint),
      ),
    );
  const prefixByFingerprint = new Map(
    existing.map((row) => [row.sourceFingerprint, row.contextPrefix]),
  );

  const rows = chunks.map((chunk, index) => {
    const fingerprint = fingerprints[index] ?? null;
    const reusedPrefix =
      fingerprint === null ? undefined : prefixByFingerprint.get(fingerprint);
    return {
      documentId,
      organizationId: document.organizationId,
      ordinal: chunk.ordinal,
      headingPath: chunk.headingPath,
      content: chunk.content,
      // A chunk without a reused line is searchable on its breadcrumb until the
      // situating step writes one; the null fingerprint is what queues it.
      contextPrefix:
        reusedPrefix ??
        buildCompanyChunkBreadcrumb({
          title: document.title,
          headingPath: chunk.headingPath,
        }),
      sourceFingerprint: reusedPrefix === undefined ? null : fingerprint,
      embeddingVersion: CHUNK_EMBEDDING_VERSION,
      charCount: chunk.content.length,
    };
  });

  return database.transaction(async (transaction) => {
    if (rows.length > 0) {
      await transaction
        .insert(companyChunk)
        .values(rows)
        .onConflictDoUpdate({
          target: [
            companyChunk.documentId,
            companyChunk.ordinal,
            companyChunk.embeddingVersion,
          ],
          set: {
            headingPath: sql`excluded.heading_path`,
            content: sql`excluded.content`,
            contextPrefix: sql`excluded.context_prefix`,
            sourceFingerprint: sql`excluded.source_fingerprint`,
            charCount: sql`excluded.char_count`,
            // The vector embeds prefix and content together, so it survives only
            // while neither moved.
            embedding: sql`case when ${companyChunk.content} is distinct from excluded.content
                           or ${companyChunk.contextPrefix} is distinct from excluded.context_prefix
                           then null else ${companyChunk.embedding} end`,
            embeddingModel: sql`case when ${companyChunk.content} is distinct from excluded.content
                                or ${companyChunk.contextPrefix} is distinct from excluded.context_prefix
                                then null else ${companyChunk.embeddingModel} end`,
            // $onUpdate does not fire inside a conflict set clause.
            updatedAt: new Date(),
          },
        });
    }

    const pruned = await transaction
      .delete(companyChunk)
      .where(
        and(
          eq(companyChunk.documentId, documentId),
          eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
          gte(companyChunk.ordinal, rows.length),
        ),
      )
      .returning({ id: companyChunk.id });

    return {
      chunkCount: rows.length,
      reusedContextCount: rows.filter((row) => row.sourceFingerprint !== null)
        .length,
      prunedCount: pruned.length,
    };
  });
}
