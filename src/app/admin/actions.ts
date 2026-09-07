"use server";
import { revalidatePath } from "next/cache";
import { INNGEST_EVENT_IMPORTS_BATCH_RUN } from "@/lib/constants/inngest-events";
import { AppRoute } from "@/lib/enums/routes";
import {
  createImportBatchSchema,
  importBatchIdSchema,
} from "@/lib/schemas";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { inngest } from "@/server/inngest";
import { assertPlatformAdmin } from "@/server/services/platform/assert-platform-admin";
import { createImportBatch } from "@/server/services/imports/create-import-batch";
import { retryFailedImportItems } from "@/server/services/imports/retry-failed-import-items";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Parse a pasted block of GitHub logins, open a batch, and queue it to run. */
export const createImportBatchAction = createAuthenticatedAction({
  schema: createImportBatchSchema,
  handler: async ({ input, user }) => {
    await assertPlatformAdmin({ userId: user.id });

    const result = await createImportBatch({
      createdByUserId: user.id,
      rawLogins: input.rawLogins,
      note: input.note,
      isSearchableOnImport: input.isSearchableOnImport,
    });

    await inngest.send({
      id: `imports-batch-run-${result.batchId}`,
      name: INNGEST_EVENT_IMPORTS_BATCH_RUN,
      data: { batchId: result.batchId },
    });

    revalidatePath(AppRoute.AdminImports);
    return result;
  },
});

/** Reopen a batch's retryable failures and re-queue it to run again. */
export const retryFailedImportItemsAction = createAuthenticatedAction({
  schema: importBatchIdSchema,
  handler: async ({ input, user }) => {
    await assertPlatformAdmin({ userId: user.id });

    const retriedCount = await retryFailedImportItems({
      batchId: input.batchId,
    });

    if (retriedCount > 0) {
      await inngest.send({
        // Not stable on purpose: a fixed id would drop every retry after the
        // first. The workflow's singleton is what collapses a double click.
        id: `imports-batch-run-${input.batchId}-retry-${Date.now()}`,
        name: INNGEST_EVENT_IMPORTS_BATCH_RUN,
        data: { batchId: input.batchId },
      });
    }

    revalidatePath(`${AppRoute.AdminImports}/${input.batchId}`);
    return { retriedCount };
  },
});
