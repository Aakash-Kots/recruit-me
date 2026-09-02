import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { ClaimCitationError } from "@/lib/errors/claims";
import { ValidationError } from "@/lib/errors/common";
import type { ClaimVerdict } from "@/lib/enums/claims";
import { adjudicateClaim } from "@/server/services/verification/adjudicate-claim";
import { gatherClaimEvidence } from "@/server/services/verification/gather-claim-evidence";
import { storeClaimVerdicts } from "@/server/services/verification/store-claim-verdicts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdjudicateClaimActivityInput = {
  candidateProfileId: string;
  profileClaimId: string;
};

type AdjudicateClaimActivityResult = {
  writtenCount: number;
  failedCount: number;
  skippedCount: number;
  verdict: ClaimVerdict | null;
  promptTokens: number;
  /** Null when the provider reports no cache accounting at all. */
  cachedPromptTokens: number | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// One step rather than three: step outputs share a 4 MiB cap across a run, and a
// bundle held across a boundary would be the deserialized copy rather than the
// one the model read, which is the whole point of snapshotting it.
/** Judge one claim against freshly gathered evidence and record the verdict. */
export async function executeAdjudicateClaimActivity(
  input: AdjudicateClaimActivityInput,
): Promise<AdjudicateClaimActivityResult> {
  const skipped: AdjudicateClaimActivityResult = {
    writtenCount: 0,
    failedCount: 0,
    skippedCount: 1,
    verdict: null,
    promptTokens: 0,
    cachedPromptTokens: null,
  };

  try {
    const gathered = await gatherClaimEvidence({
      candidateProfileId: input.candidateProfileId,
      profileClaimId: input.profileClaimId,
    });
    // A re-extraction replaced the claim mid-run. Its replacement is adjudicated
    // by the next run; writing now would only fail a foreign key.
    if (!gathered) return skipped;

    const adjudicated = await adjudicateClaim(gathered);
    const writtenCount = await storeClaimVerdicts({
      verdicts: [adjudicated.verdict],
    });

    return {
      writtenCount,
      failedCount: 0,
      skippedCount: 0,
      verdict: adjudicated.verdict.verdict,
      promptTokens: adjudicated.promptTokens,
      cachedPromptTokens: adjudicated.cachedPromptTokens,
    };
  } catch (error) {
    // Absorbed rather than rethrown: these reproduce on retry, and one model
    // slip must not discard the nineteen verdicts already paid for. An absent
    // row reads as "not yet adjudicated", which is exactly what happened.
    if (
      error instanceof ClaimCitationError ||
      error instanceof StructuredCompletionError ||
      error instanceof StructuredCompletionTruncatedError ||
      error instanceof ValidationError
    ) {
      return { ...skipped, skippedCount: 0, failedCount: 1 };
    }
    throw toInngestError(error);
  }
}
