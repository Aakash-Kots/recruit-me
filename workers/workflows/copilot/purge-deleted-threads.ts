import {
  COPILOT_THREAD_PURGE_CRON,
  COPILOT_THREAD_PURGE_RETRIES,
} from "@/lib/constants/copilot";
import { executePurgeDeletedThreadsActivity } from "../../activities/copilot/purge-deleted-threads";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// One bounded batch per night; a backlog drains over successive runs.
/** Permanently delete copilot threads left in Deleted past retention. */
export const purgeDeletedCopilotThreadsFunction = inngest.createFunction(
  {
    id: "copilot-purge-deleted-threads",
    retries: COPILOT_THREAD_PURGE_RETRIES,
  },
  { cron: COPILOT_THREAD_PURGE_CRON },
  async ({ step }) => {
    const purgedCount = await step.run("purge-batch", () =>
      executePurgeDeletedThreadsActivity(),
    );
    return { purgedCount };
  },
);
