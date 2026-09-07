import { GITHUB_IMPORT_FANOUT_SLICE_PAUSE } from "@/lib/constants/github";
import { INNGEST_EVENT_IMPORTS_BATCH_RUN } from "@/lib/constants/inngest-events";
import { batchImportItemsForFanout } from "@/lib/helpers/imports/batch-import-items-for-fanout";
import { executeImportBatchItemActivity } from "../../activities/imports/import-batch-item";
import { executeListPendingImportItemsActivity } from "../../activities/imports/list-pending-import-items";
import { executeMarkImportBatchFailedActivity } from "../../activities/imports/mark-import-batch-failed";
import { executeStartImportBatchActivity } from "../../activities/imports/start-import-batch";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Attempts one item's import step makes before it gives up. */
const IMPORT_BATCH_ITEM_RETRIES = 3;

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Run every pending item in an admin-submitted GitHub import batch, paced in slices. */
export const runImportBatchFunction = inngest.createFunction(
  {
    id: "imports-run-batch",
    retries: IMPORT_BATCH_ITEM_RETRIES,
    // Two runs of one batch would both claim its pending items, importing a
    // login twice and double-counting the rollup.
    singleton: { key: "event.data.batchId", mode: "skip" },
    onFailure: async ({ event, step }) => {
      const { batchId } = event.data.event.data;
      // Guarded inside the activity: a run that already completed is left alone.
      await step.run("mark-batch-failed", () =>
        executeMarkImportBatchFailedActivity({ batchId }),
      );
    },
  },
  { event: INNGEST_EVENT_IMPORTS_BATCH_RUN },
  async ({ event, step }) => {
    const { batchId } = event.data;

    const { isSearchableOnImport } = await step.run("start-batch", () =>
      executeStartImportBatchActivity({ batchId }),
    );

    const items = await step.run("list-pending-items", () =>
      executeListPendingImportItemsActivity({ batchId }),
    );

    // Sliced rather than run all at once, so a thousand-login batch does not
    // burn the same GitHub token's quota in one burst.
    const slices = batchImportItemsForFanout(items);

    for (const [sliceIndex, slice] of slices.entries()) {
      for (const item of slice) {
        await step.run(`import-item-${item.id}`, () =>
          executeImportBatchItemActivity({
            batchId,
            itemId: item.id,
            login: item.login,
            isSearchable: isSearchableOnImport,
          }),
        );
      }

      if (sliceIndex < slices.length - 1) {
        await step.sleep(
          `pause-after-slice-${sliceIndex}`,
          GITHUB_IMPORT_FANOUT_SLICE_PAUSE,
        );
      }
    }

    return { itemCount: items.length };
  },
);
