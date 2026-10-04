import { CAPTURE_PROJECTION_RETRIES } from "@/lib/constants/capture";
import {
  INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED,
  INNGEST_EVENT_CAPTURE_SCOPE_APPENDED,
} from "@/lib/constants/inngest-events";
import { executeListStaleCaptureScopesActivity } from "../../activities/capture/list-stale-capture-scopes";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIRST_PAGE_CURSOR = "start";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Fans each stale scope out to the projection function, whose concurrency limit
// paces the load. Step ids are keyed on the page cursor, so a replayed run
// rebuilds the same ids; a second request while one walks is dropped.
/** Re-project every capture scope a projector version bump left stale. */
export const replayCaptureProjectionFunction = inngest.createFunction(
  {
    id: "capture-replay-projection",
    retries: CAPTURE_PROJECTION_RETRIES,
    singleton: { mode: "skip" },
  },
  { event: INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED },
  async ({ step }) => {
    let afterScopeId: string | null = null;
    let enqueuedCount = 0;
    do {
      const pageKey: string = afterScopeId ?? FIRST_PAGE_CURSOR;
      const page = await step.run(`list-stale-${pageKey}`, () =>
        executeListStaleCaptureScopesActivity({ afterScopeId }),
      );
      if (page.scopeIds.length > 0) {
        await step.sendEvent(
          `enqueue-${pageKey}`,
          page.scopeIds.map((scopeId) => ({
            name: INNGEST_EVENT_CAPTURE_SCOPE_APPENDED,
            data: { scopeId },
          })),
        );
      }
      enqueuedCount += page.scopeIds.length;
      afterScopeId = page.nextCursor;
    } while (afterScopeId !== null);
    return { enqueuedCount };
  },
);
