import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { ClaimCitationError, ClaimSourceChangedError } from "@/lib/errors/claims";
import { ValidationError } from "@/lib/errors/common";
import { ClaimVerdictSource, type ClaimVerdict } from "@/lib/enums/claims";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { db } from "@/server/db/client";
import { adjudicateClaim } from "@/server/services/verification/adjudicate-claim";
import { gatherClaimEvidence } from "@/server/services/verification/gather-claim-evidence";
import { loadGithubEvidenceSource } from "@/server/services/verification/helpers";
import { storeClaimVerdicts } from "@/server/services/verification/store-claim-verdicts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdjudicateClaimBatchActivityInput = {
  candidateProfileId: string;
  profileClaimIds: string[];
};

type AdjudicateClaimBatchActivityResult = {
  writtenCount: number;
  failedCount: number;
  skippedCount: number;
  /** Verdicts settled by rule, so the completions this batch avoided are visible. */
  ruleDecidedCount: number;
  /** Verdicts the decision-model pre-screen settled, the other avoided completions. */
  classifierDecidedCount: number;
  verdictCounts: Partial<Record<ClaimVerdict, number>>;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// One step per batch rather than per claim: the corpus behind every bundle is
// identical and costs up to 100K commit rows, so it is loaded once and shared.
/** Judge a batch of claims against one corpus load and record their verdicts. */
export async function executeAdjudicateClaimBatchActivity(
  input: AdjudicateClaimBatchActivityInput,
): Promise<AdjudicateClaimBatchActivityResult> {
  const result: AdjudicateClaimBatchActivityResult = {
    writtenCount: 0,
    failedCount: 0,
    skippedCount: 0,
    ruleDecidedCount: 0,
    classifierDecidedCount: 0,
    verdictCounts: {},
  };

  try {
    const corpus = buildGithubEvidenceCorpus(
      await loadGithubEvidenceSource({
        candidateProfileId: input.candidateProfileId,
        database: db,
      }),
    );

    for (const profileClaimId of input.profileClaimIds) {
      try {
        const gathered = await gatherClaimEvidence({
          candidateProfileId: input.candidateProfileId,
          profileClaimId,
          corpus,
        });
        // A re-extraction replaced the claim mid-run. Its replacement is
        // adjudicated by the next run; writing now would only fail a foreign key.
        if (!gathered) {
          result.skippedCount += 1;
          continue;
        }

        const adjudicated = await adjudicateClaim(gathered);
        result.writtenCount += await storeClaimVerdicts({
          verdicts: [adjudicated],
        });
        if (adjudicated.verdictSource === ClaimVerdictSource.Rule) {
          result.ruleDecidedCount += 1;
        }
        if (adjudicated.verdictSource === ClaimVerdictSource.Classifier) {
          result.classifierDecidedCount += 1;
        }
        result.verdictCounts[adjudicated.verdict] =
          (result.verdictCounts[adjudicated.verdict] ?? 0) + 1;
      } catch (error) {
        // Nothing went wrong and a retry cannot help: the claim was replaced
        // during the completion itself, after the pre-flight check above.
        if (error instanceof ClaimSourceChangedError) {
          result.skippedCount += 1;
          continue;
        }

        // Absorbed rather than rethrown: these reproduce on retry, and one slip
        // must not discard the verdicts this batch already paid for.
        if (
          error instanceof ClaimCitationError ||
          error instanceof StructuredCompletionError ||
          error instanceof StructuredCompletionTruncatedError ||
          error instanceof ValidationError
        ) {
          result.failedCount += 1;
          continue;
        }
        throw error;
      }
    }

    return result;
  } catch (error) {
    throw toInngestError(error);
  }
}
