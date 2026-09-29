import {
  COMPANY_SOURCE_SCHEDULE_CRON,
  COMPANY_SOURCE_SYNC_RETRIES,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_SOURCE_SYNC } from "@/lib/constants/inngest-events";
import { executeClaimDueCompanySourcesActivity } from "../../activities/company-context/claim-due-company-sources";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// A tick that overlaps a slow one is skipped; SKIP LOCKED covers the rest.
/** Lease every pull source whose sync is due and kick a sync for each. */
export const scheduleCompanySourcesFunction = inngest.createFunction(
  {
    id: "company-context-schedule-sources",
    retries: COMPANY_SOURCE_SYNC_RETRIES,
    singleton: { mode: "skip" },
  },
  { cron: COMPANY_SOURCE_SCHEDULE_CRON },
  async ({ step }) => {
    const claimed = await step.run("claim-due", () => executeClaimDueCompanySourcesActivity());
    if (claimed.length === 0) return { claimed: 0 };

    // Keyed on the lease, so a replayed tick sends each kick once.
    await step.sendEvent(
      "kick-syncs",
      claimed.map((source) => ({
        name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
        id: `company-source-sync-${source.sourceId}-lease-${source.leaseUntilMs}`,
        data: {
          sourceId: source.sourceId,
          organizationId: source.organizationId,
          expectedCursorVersion: null,
        },
      })),
    );
    return { claimed: claimed.length };
  },
);
