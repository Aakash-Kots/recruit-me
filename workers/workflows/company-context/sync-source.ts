import {
  COMPANY_SOURCE_SYNC_ORG_CONCURRENCY,
  COMPANY_SOURCE_SYNC_RETRIES,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_SOURCE_SYNC } from "@/lib/constants/inngest-events";
import { CompanySourceSyncPageOutcome } from "@/lib/enums/company-context";
import { executeFailCompanySourceSyncActivity } from "../../activities/company-context/fail-company-source-sync";
import { executeSyncCompanySourcePageActivity } from "../../activities/company-context/sync-company-source-page";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// One run is one page; a page with more to read sends the next run rather than
// looping, so every run stays short and a lost chain resumes from the cursor.
/** Sync one bounded page of a pull source, then chain the next page. */
export const syncCompanySourceFunction = inngest.createFunction(
  {
    id: "company-context-sync-source",
    retries: COMPANY_SOURCE_SYNC_RETRIES,
    concurrency: [
      { key: "event.data.sourceId", limit: 1 },
      {
        key: "event.data.organizationId",
        limit: COMPANY_SOURCE_SYNC_ORG_CONCURRENCY,
      },
    ],
    onFailure: async ({ event, step }) => {
      const { sourceId } = event.data.event.data;
      await step.run("fail-sync", () =>
        executeFailCompanySourceSyncActivity({
          sourceId,
          message: event.data.error.message,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_COMPANY_SOURCE_SYNC },
  async ({ event, runId, step }) => {
    const { sourceId, organizationId, expectedCursorVersion } = event.data;

    const result = await step.run("sync-page", () =>
      executeSyncCompanySourcePageActivity({
        sourceId,
        expectedCursorVersion,
        syncRunId: runId,
      }),
    );

    // Keyed on the version, so two chains that reach the same cursor send one event.
    if (result.outcome === CompanySourceSyncPageOutcome.Continued) {
      await step.sendEvent("continue", {
        name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
        id: `company-source-sync-${sourceId}-v${result.cursorVersion}`,
        data: {
          sourceId,
          organizationId,
          expectedCursorVersion: result.cursorVersion,
        },
      });
    }

    return result;
  },
);
