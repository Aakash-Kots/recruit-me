import {
  CAPTURE_PROJECTION_DEBOUNCE,
  CAPTURE_PROJECTION_GLOBAL_CONCURRENCY,
  CAPTURE_PROJECTION_MAX_WAIT,
  CAPTURE_PROJECTION_RETRIES,
} from "@/lib/constants/capture";
import { INNGEST_EVENT_CAPTURE_SCOPE_APPENDED } from "@/lib/constants/inngest-events";
import { executeProjectCaptureScopeActivity } from "../../activities/capture/project-capture-scope";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Every hook, segment and commit enqueues this, so the debounce collapses a burst
// into one run. One run per scope at a time keeps two diffs from racing on the
// same rows; the global limit bounds a replay's load. No `onFailure`: the
// projection is rebuilt whole, so the next event or a replay repairs it.
/** Project a capture scope into L1 rows and live metrics once its inputs settle. */
export const projectCaptureScopeFunction = inngest.createFunction(
  {
    id: "capture-project-scope",
    retries: CAPTURE_PROJECTION_RETRIES,
    debounce: {
      key: "event.data.scopeId",
      period: CAPTURE_PROJECTION_DEBOUNCE,
      timeout: CAPTURE_PROJECTION_MAX_WAIT,
    },
    concurrency: [
      { key: "event.data.scopeId", limit: 1 },
      { limit: CAPTURE_PROJECTION_GLOBAL_CONCURRENCY },
    ],
  },
  { event: INNGEST_EVENT_CAPTURE_SCOPE_APPENDED },
  async ({ event, step }) => {
    const { scopeId } = event.data;

    await step.run("project", () =>
      executeProjectCaptureScopeActivity({ scopeId }),
    );
  },
);
