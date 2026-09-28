import { ReviewSandboxGoneError } from "@/lib/errors/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import type { PolledCodeReviewBatch } from "@/lib/types/code-review";
import { connectReviewSandbox } from "@/server/sandbox/e2b-review-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PollCodeReviewBatchInput = {
  providerSandboxId: string;
  slotIndexes: readonly number[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The runner writes outcome.json last, so its presence alone means a slot is
// done; collect reads the rest. A gone VM has nothing left to wait for.
/** Which of a batch's slots have not written their outcome yet. */
export async function pollCodeReviewBatch({
  providerSandboxId,
  slotIndexes,
}: PollCodeReviewBatchInput): Promise<PolledCodeReviewBatch> {
  try {
    const sandbox = await connectReviewSandbox({ providerSandboxId });
    const outcomes = await Promise.all(
      slotIndexes.map((slotIndex) =>
        sandbox.readFile(buildCodeReviewSlotPaths(slotIndex).outcomeFile),
      ),
    );
    return {
      pendingSlotIndexes: slotIndexes.filter((_, index) => outcomes[index] === null),
      isSandboxGone: false,
    };
  } catch (error) {
    if (error instanceof ReviewSandboxGoneError) {
      return { pendingSlotIndexes: [], isSandboxGone: true };
    }
    throw error;
  }
}
