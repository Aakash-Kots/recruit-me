import { CodeReviewSlotOutcome, CodeReviewSlotVerdictKind } from "@/lib/enums/code-review";
import { ReviewSandboxGoneError } from "@/lib/errors/code-review";
import { toCodeReviewVerdict } from "@/lib/helpers/code-review/to-code-review-verdict";
import type {
  CollectedCodeReviewVerdict,
  StartedCodeReviewSlot,
} from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { connectReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";
import { readCodeReviewSlot } from "@/server/services/code-review/read-code-review-slot";
import { readEvalRunProvenance } from "@/server/services/code-review/read-eval-run-provenance";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectCodeReviewBatchInput = {
  providerSandboxId: string;
  slots: readonly StartedCodeReviewSlot[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SANDBOX_GONE_ERROR = "The review sandbox ended before its results were read.";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read-only, so a retry after a transient failure still finds the VM and its
// files; the release step kills it once these verdicts are checkpointed. Only
// verified citations cross the step boundary, never a cited file's body.
/** Read back and verify every started slot of a batch, one verdict per run. */
export async function collectCodeReviewBatch({
  providerSandboxId,
  slots,
  database = db,
}: CollectCodeReviewBatchInput): Promise<CollectedCodeReviewVerdict[]> {
  try {
    const sandbox = await connectReviewSandbox({ providerSandboxId });
    return await Promise.all(
      slots.map(async ({ runId, attempt, slotIndex }) => {
        // Still running at the poll limit counts as the runner's own timeout.
        const result = (await readCodeReviewSlot({ sandbox, slotIndex })) ?? {
          outcome: CodeReviewSlotOutcome.TimedOut,
          error: null,
        };
        const provenance = await readEvalRunProvenance({ runId, database });
        return { runId, attempt, verdict: toCodeReviewVerdict({ result, ...provenance }) };
      }),
    );
  } catch (error) {
    if (!(error instanceof ReviewSandboxGoneError)) throw error;
    return slots.map(({ runId, attempt }) => ({
      runId,
      attempt,
      verdict: { kind: CodeReviewSlotVerdictKind.Failed, error: SANDBOX_GONE_ERROR },
    }));
  }
}
