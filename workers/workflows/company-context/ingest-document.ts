import {
  COMPANY_DOCUMENT_INGEST_CONCURRENCY_LIMIT,
  COMPANY_DOCUMENT_INGEST_RETRIES,
  COMPANY_DOCUMENT_INGEST_SOURCE_CONCURRENCY,
  COMPANY_DOCUMENT_INGESTABLE_STATUSES,
  COMPANY_DOCUMENT_INGESTING_STATUSES,
} from "@/lib/constants/company-context";
import {
  INNGEST_EVENT_COMPANY_DOCUMENT_INDEX,
  INNGEST_EVENT_COMPANY_DOCUMENT_INGEST,
} from "@/lib/constants/inngest-events";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { executeMarkDocumentStatusActivity } from "../../activities/company-context/mark-document-status";
import { executeNormalizeDocumentActivity } from "../../activities/company-context/normalize-document";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Normalize a company document, uploaded or pulled, into versioned markdown. */
export const ingestCompanyDocumentFunction = inngest.createFunction(
  {
    id: "company-context-ingest-document",
    retries: COMPANY_DOCUMENT_INGEST_RETRIES,
    // Keyed per source: a workspace has one upload source, so a bulk drop still
    // cannot starve other workspaces, and a crawl's ingests stay polite to its site.
    concurrency: [
      {
        key: "event.data.sourceId",
        limit: COMPANY_DOCUMENT_INGEST_SOURCE_CONCURRENCY,
      },
      { limit: COMPANY_DOCUMENT_INGEST_CONCURRENCY_LIMIT },
    ],
    onFailure: async ({ event, step }) => {
      const { documentId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkDocumentStatusActivity({
          documentId,
          status: CompanyDocumentStatus.Failed,
          ingestError: event.data.error.message,
          // A late failure must never downgrade a document that already parsed.
          expectedCurrentStatuses: COMPANY_DOCUMENT_INGESTING_STATUSES,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_COMPANY_DOCUMENT_INGEST },
  async ({ event, runId, step }) => {
    const { documentId, organizationId } = event.data;

    await step.run("mark-processing", () =>
      executeMarkDocumentStatusActivity({
        documentId,
        status: CompanyDocumentStatus.Processing,
        expectedCurrentStatuses: COMPANY_DOCUMENT_INGESTABLE_STATUSES,
      }),
    );

    const outcome = await step.run("normalize-document", () =>
      executeNormalizeDocumentActivity({ documentId }),
    );

    // Keyed on this run, not the version: an unchanged re-ingest keeps its
    // version, and a version key would dedupe its index away and strand it at parsed.
    await step.sendEvent("trigger-index", {
      name: INNGEST_EVENT_COMPANY_DOCUMENT_INDEX,
      id: `company-context-index-${runId}`,
      data: { organizationId, documentId, version: outcome.version },
    });

    return outcome;
  },
);
