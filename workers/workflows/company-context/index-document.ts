import {
  COMPANY_CHUNK_CONTEXT_BATCH_SIZE,
  COMPANY_CONTEXT_INDEX_CONCURRENCY_LIMIT,
  COMPANY_CONTEXT_INDEX_RETRIES,
  COMPANY_DOCUMENT_INDEXABLE_STATUSES,
  COMPANY_DOCUMENT_INDEXING_STATUSES,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_DOCUMENT_INDEX } from "@/lib/constants/inngest-events";
import { batchChunkIdsForEmbedding } from "@/lib/helpers/chunks/batch-chunk-ids-for-embedding";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import {
  CompanyChunkPending,
  CompanyDocumentStatus,
} from "@/lib/enums/company-context";
import { executeEmbedCompanyChunkBatchActivity } from "../../activities/company-context/embed-company-chunk-batch";
import { executeListPendingCompanyChunksActivity } from "../../activities/company-context/list-pending-company-chunks";
import { executeMarkDocumentStatusActivity } from "../../activities/company-context/mark-document-status";
import { executePersistChunksActivity } from "../../activities/company-context/persist-chunks";
import { executeWriteChunkContextsActivity } from "../../activities/company-context/write-chunk-contexts";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Split, situate and embed one version of a company document so search can reach it. */
export const indexCompanyDocumentFunction = inngest.createFunction(
  {
    id: "company-context-index-document",
    retries: COMPANY_CONTEXT_INDEX_RETRIES,
    // Serialized per document: a run still embedding one version could store a
    // vector over chunks the next version just re-cut. Queued, never skipped.
    concurrency: [
      { key: "event.data.documentId", limit: 1 },
      { limit: COMPANY_CONTEXT_INDEX_CONCURRENCY_LIMIT },
    ],
    onFailure: async ({ event, step }) => {
      const { documentId, version } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkDocumentStatusActivity({
          documentId,
          status: CompanyDocumentStatus.Failed,
          ingestError: event.data.error.message,
          // Scoped to the version and statuses this run owned, so a late failure
          // never touches a document a newer ingest has since moved on.
          expectedCurrentStatuses: COMPANY_DOCUMENT_INDEXING_STATUSES,
          version,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_COMPANY_DOCUMENT_INDEX },
  async ({ event, step }) => {
    const { documentId, version } = event.data;

    const isClaimed = await step.run("mark-indexing", () =>
      executeMarkDocumentStatusActivity({
        documentId,
        status: CompanyDocumentStatus.Indexing,
        expectedCurrentStatuses: COMPANY_DOCUMENT_INDEXABLE_STATUSES,
        version,
      }),
    );
    // A newer version or a fresh ingest owns the document; its own run indexes it.
    if (!isClaimed) return { isSkipped: true };

    const rebuilt = await step.run("persist-chunks", () =>
      executePersistChunksActivity({ documentId, version }),
    );

    const pendingContext = await step.run("list-pending-context", () =>
      executeListPendingCompanyChunksActivity({
        documentId,
        pending: CompanyChunkPending.Context,
      }),
    );
    const contextBatches = splitIntoBatches(
      pendingContext.chunkIds,
      COMPANY_CHUNK_CONTEXT_BATCH_SIZE,
    );

    // Sequential: the situating model is a free endpoint with a tight rate limit.
    let writtenContextCount = 0;
    let skippedContextCount = 0;
    for (const batch of contextBatches) {
      const [first] = batch;
      if (!first) continue;

      // Keyed on a chunk id, never a position, so replay memoization stays aligned.
      const result = await step.run(`write-context-${first}`, () =>
        executeWriteChunkContextsActivity({ documentId, chunkIds: batch }),
      );
      writtenContextCount += result.writtenCount;
      skippedContextCount += result.skippedCount;
    }

    // Listed after situating, since a new line nulls the vector it replaces.
    const pendingEmbeddings = await step.run("list-pending-embeddings", () =>
      executeListPendingCompanyChunksActivity({
        documentId,
        pending: CompanyChunkPending.Embedding,
      }),
    );

    let embeddedCount = 0;
    for (const batch of batchChunkIdsForEmbedding(pendingEmbeddings.chunkIds)) {
      const [first] = batch;
      if (!first) continue;

      const result = await step.run(`embed-company-chunks-${first}`, () =>
        executeEmbedCompanyChunkBatchActivity({ chunkIds: batch }),
      );
      embeddedCount += result.embeddedCount;
    }

    await step.run("mark-indexed", () =>
      executeMarkDocumentStatusActivity({
        documentId,
        status: CompanyDocumentStatus.Indexed,
        expectedCurrentStatuses: [CompanyDocumentStatus.Indexing],
        version,
      }),
    );

    // Skipped lines are reported, since a chunk left on its breadcrumb still
    // searches but reads as fully situated in the row count.
    return {
      chunkCount: rebuilt.chunkCount,
      reusedContextCount: rebuilt.reusedContextCount,
      prunedCount: rebuilt.prunedCount,
      writtenContextCount,
      skippedContextCount,
      embeddedCount,
    };
  },
);
