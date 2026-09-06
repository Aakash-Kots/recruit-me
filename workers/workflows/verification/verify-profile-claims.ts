import { INNGEST_EVENT_CLAIMS_VERIFY } from "@/lib/constants/inngest-events";
import {
  CLAIMS_VERIFY_CONCURRENCY_LIMIT,
  CLAIMS_VERIFY_RETRIES,
} from "@/lib/constants/verification";
import { ClaimVerdict } from "@/lib/enums/claims";
import { batchClaimsForAdjudication } from "@/lib/helpers/verification/batch-claims-for-adjudication";
import { executeAdjudicateClaimBatchActivity } from "../../activities/verification/adjudicate-claim-batch";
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
    // Safe here only because each verdict is written the moment it is
    // adjudicated: whatever the cancelled run finished survives, and the
    // superseding run's staleness check skips it rather than paying again.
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
    // Spending up to sixty completions to record that would be recording lies.
    if (!loaded.hasSyncedEvidence) {
      return {
        claimCount: 0,
        notVerifiableCount: loaded.notVerifiableCount,
        cappedCount: loaded.cappedCount,
        adjudicatedCount: 0,
        failedCount: 0,
        skippedCount: 0,
        verdictCounts: {},
        skippedForMissingEvidence: true,
        skippedForEmptyClaimSet: false,
      };
    }

    // Synced but with nothing to adjudicate. Every producer of this event fans
    // out unconditionally, so the skip has to be decided here.
    if (loaded.profileClaimIds.length === 0) {
      return {
        claimCount: 0,
        notVerifiableCount: loaded.notVerifiableCount,
        cappedCount: loaded.cappedCount,
        adjudicatedCount: 0,
        failedCount: 0,
        skippedCount: 0,
        verdictCounts: {},
        skippedForMissingEvidence: false,
        skippedForEmptyClaimSet: true,
      };
    }

    let adjudicatedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let ruleDecidedCount = 0;
    const verdictCounts: Partial<Record<ClaimVerdict, number>> = {};

    // Batched so each step loads the shared corpus once, and sequential because
    // concurrent high-reasoning completions would blow past the quota cap.
    for (const batch of batchClaimsForAdjudication(loaded.profileClaimIds)) {
      const [firstClaimId] = batch;
      if (!firstClaimId) continue;

      // Keyed on the first claim's identity, never a position: a position shifts
      // when a claim is dropped between attempts and desynchronises memoization.
      const result = await step.run(`adjudicate-${firstClaimId}`, () =>
        executeAdjudicateClaimBatchActivity({
          candidateProfileId,
          profileClaimIds: batch,
        }),
      );

      adjudicatedCount += result.writtenCount;
      failedCount += result.failedCount;
      skippedCount += result.skippedCount;
      ruleDecidedCount += result.ruleDecidedCount;
      for (const verdict of Object.values(ClaimVerdict)) {
        const count = result.verdictCounts[verdict];
        if (count) verdictCounts[verdict] = (verdictCounts[verdict] ?? 0) + count;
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
      // The completions this run did not have to buy, which is the only place
      // the saving is visible without querying the usage ledger.
      ruleDecidedCount,
      verdictCounts,
      skippedForMissingEvidence: false,
      skippedForEmptyClaimSet: false,
    };
  },
);
