import { INNGEST_EVENT_CLAIMS_VERIFY } from "@/lib/constants/inngest-events";
import {
  CLAIMS_VERIFY_CONCURRENCY_LIMIT,
  CLAIMS_VERIFY_RETRIES,
} from "@/lib/constants/verification";
import type { ClaimVerdict } from "@/lib/enums/claims";
import { executeAdjudicateClaimActivity } from "../../activities/verification/adjudicate-claim";
import { executeListClaimsToVerifyActivity } from "../../activities/verification/list-claims-to-verify";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Adjudicate a candidate's claims against the GitHub evidence that bears on them. */
export const verifyProfileClaimsFunction = inngest.createFunction(
  {
    id: "verification-verify-profile-claims",
    retries: CLAIMS_VERIFY_RETRIES,
    // Serialized per candidate so a resync and a resume update never adjudicate
    // the same claim at once, and capped globally because a backfill runs this
    // same path and would otherwise starve live ingestion of provider quota.
    concurrency: [
      { key: "event.data.candidateProfileId", limit: 1 },
      { limit: CLAIMS_VERIFY_CONCURRENCY_LIMIT },
    ],
    // Safe here only because each verdict is written by its own step: whatever
    // the cancelled run finished survives, and the superseding run's staleness
    // check skips it rather than paying for it again.
    cancelOn: [
      { event: INNGEST_EVENT_CLAIMS_VERIFY, match: "data.candidateProfileId" },
    ],
    // No onFailure: there is no verification status column to repair, and a
    // partial run leaves correct verdicts for the claims it reached and none for
    // the rest, which is the honest state to leave behind.
  },
  { event: INNGEST_EVENT_CLAIMS_VERIFY },
  async ({ event, step }) => {
    const { candidateProfileId } = event.data;

    const loaded = await step.run("load-claims-to-verify", () =>
      executeListClaimsToVerifyActivity({ candidateProfileId }),
    );

    // Without a synced account every verdict would be `unsupported` for the
    // wrong reason — we never looked, rather than looked and found nothing.
    // Spending twenty completions to record that would be recording twenty lies.
    if (!loaded.hasSyncedEvidence) {
      return {
        claimCount: 0,
        notVerifiableCount: loaded.notVerifiableCount,
        cappedCount: loaded.cappedCount,
        adjudicatedCount: 0,
        failedCount: 0,
        skippedCount: 0,
        verdictCounts: {},
        promptTokens: 0,
        cachedPromptTokens: null,
        skippedForMissingEvidence: true,
      };
    }

    let adjudicatedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let promptTokens = 0;
    // Null until some provider reports cache accounting, so a provider that
    // reports nothing stays distinguishable from one reporting a miss.
    let cachedPromptTokens: number | null = null;
    const verdictCounts: Partial<Record<ClaimVerdict, number>> = {};

    // Sequential rather than parallel: the SDK charges two round trips per
    // parallel step, and twenty concurrent high-reasoning completions would blow
    // straight past the quota this function's concurrency limit protects.
    for (const profileClaimId of loaded.profileClaimIds) {
      // Keyed on the claim's identity, never its position: a position shifts when
      // a claim is dropped between attempts and desynchronises memoization.
      const result = await step.run(`adjudicate-${profileClaimId}`, () =>
        executeAdjudicateClaimActivity({ candidateProfileId, profileClaimId }),
      );

      adjudicatedCount += result.writtenCount;
      failedCount += result.failedCount;
      skippedCount += result.skippedCount;
      promptTokens += result.promptTokens;
      if (result.cachedPromptTokens !== null) {
        cachedPromptTokens =
          (cachedPromptTokens ?? 0) + result.cachedPromptTokens;
      }
      if (result.verdict) {
        verdictCounts[result.verdict] =
          (verdictCounts[result.verdict] ?? 0) + 1;
      }
    }

    // Every cap reports what it discarded: a silently truncated claim set reads
    // downstream as a candidate with less to say.
    return {
      claimCount: loaded.profileClaimIds.length,
      notVerifiableCount: loaded.notVerifiableCount,
      cappedCount: loaded.cappedCount,
      adjudicatedCount,
      failedCount,
      skippedCount,
      verdictCounts,
      promptTokens,
      cachedPromptTokens,
      skippedForMissingEvidence: false,
    };
  },
);
