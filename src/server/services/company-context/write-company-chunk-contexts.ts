import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { MODEL_COMPANY_CHUNK_CONTEXT } from "@/lib/constants/models";
import { OPENROUTER_FREE_PROVIDER_PREFERENCES } from "@/lib/constants/openrouter";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { buildCompanyChunkBreadcrumb } from "@/lib/helpers/company-context/build-company-chunk-breadcrumb";
import { buildCompanyChunkContextMessages } from "@/lib/helpers/company-context/build-company-chunk-context-messages";
import { buildCompanyChunkFingerprint } from "@/lib/helpers/company-context/build-company-chunk-fingerprint";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import { companyChunkContextResponseSchema } from "@/lib/schemas";
import type { CompanyChunkContextCounts } from "@/lib/types/company-context";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyChunk, companyDocument } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteCompanyChunkContextsInput = {
  documentId: string;
  chunkIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A failed or malformed completion is never fatal: the batch keeps its
// breadcrumb-only prefix and null fingerprint, so the next index run retries it.
/** Write the situating line for a batch of one document's chunks still missing one. */
export async function writeCompanyChunkContexts({
  documentId,
  chunkIds,
  database = db,
}: WriteCompanyChunkContextsInput): Promise<CompanyChunkContextCounts> {
  if (chunkIds.length === 0) return { writtenCount: 0, skippedCount: 0 };

  const [document] = await database
    .select({
      title: companyDocument.title,
      documentType: companyDocument.documentType,
    })
    .from(companyDocument)
    .where(eq(companyDocument.id, documentId));
  if (document === undefined) throw new CompanyDocumentNotFoundError();

  const [chunks, outlineRows] = await Promise.all([
    database
      .select({
        id: companyChunk.id,
        ordinal: companyChunk.ordinal,
        headingPath: companyChunk.headingPath,
        content: companyChunk.content,
      })
      .from(companyChunk)
      .where(
        and(
          eq(companyChunk.documentId, documentId),
          inArray(companyChunk.id, chunkIds),
          isNull(companyChunk.sourceFingerprint),
        ),
      )
      .orderBy(asc(companyChunk.ordinal)),
    database
      .select({ headingPath: companyChunk.headingPath })
      .from(companyChunk)
      .where(
        and(
          eq(companyChunk.documentId, documentId),
          eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        ),
      )
      .orderBy(asc(companyChunk.ordinal)),
  ]);
  if (chunks.length === 0) return { writtenCount: 0, skippedCount: 0 };

  const documentType = toCompanyDocumentType(document.documentType);
  const lines = await (async () => {
    try {
      const completion = await createStructuredCompletion({
        model: MODEL_COMPANY_CHUNK_CONTEXT,
        schema: companyChunkContextResponseSchema,
        schemaName: "company_chunk_context",
        stage: LlmCallStage.CompanyChunkContext,
        reasoningEffort: ReasoningEffort.Low,
        provider: OPENROUTER_FREE_PROVIDER_PREFERENCES,
        messages: buildCompanyChunkContextMessages({
          title: document.title,
          documentType,
          outline: outlineRows.map((row) => row.headingPath),
          chunks,
        }),
      });
      return completion.data.lines;
    } catch (error) {
      if (
        error instanceof StructuredCompletionError ||
        error instanceof StructuredCompletionTruncatedError
      ) {
        console.warn(
          `[company-context] Situating lines unavailable for ${documentId}: ${error.message}`,
        );
        return [];
      }
      // A timeout goes back to the step, whose own retry is cheaper than a rerun.
      throw error;
    }
  })();

  const lineByOrdinal = new Map(
    lines.flatMap((entry) => {
      const line = entry.line.trim();
      return line === "" ? [] : [[entry.ordinal, line] as const];
    }),
  );

  const updates = await Promise.all(
    chunks.flatMap((chunk) => {
      const line = lineByOrdinal.get(chunk.ordinal);
      if (line === undefined) return [];
      return [
        buildCompanyChunkFingerprint({
          title: document.title,
          documentType,
          headingPath: chunk.headingPath,
          content: chunk.content,
        }).then((fingerprint) => ({
          id: chunk.id,
          contextPrefix: `${buildCompanyChunkBreadcrumb({ title: document.title, headingPath: chunk.headingPath })}\n${line}`,
          fingerprint,
        })),
      ];
    }),
  );

  if (updates.length > 0) {
    const rows = sql.join(
      updates.map(
        (update) =>
          sql`(${update.id}::text, ${update.contextPrefix}::text, ${update.fingerprint}::text)`,
      ),
      sql`, `,
    );
    // One statement for the batch; the vector goes with the old prefix it embedded.
    await database.execute(sql`
      update ${companyChunk}
      set context_prefix = batch.context_prefix,
          source_fingerprint = batch.fingerprint,
          embedding = null,
          embedding_model = null,
          updated_at = now()
      from (values ${rows}) as batch(id, context_prefix, fingerprint)
      where ${companyChunk.id} = batch.id
    `);
  }

  return {
    writtenCount: updates.length,
    skippedCount: chunks.length - updates.length,
  };
}
