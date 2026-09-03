import { sql } from "drizzle-orm";
import { ClaimSourceChangedError } from "@/lib/errors/claims";
import type { AdjudicatedVerdict } from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import { claimEvidence } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreClaimVerdictsInput = {
  verdicts: AdjudicatedVerdict[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Postgres `foreign_key_violation`. */
const POSTGRES_FOREIGN_KEY_VIOLATION = "23503";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Write verdicts at the current evidence version, replacing any already there.
 * Re-adjudication at the same version is an update rather than a second row,
 * which is what makes a replayed step idempotent instead of a constraint error.
 */
export async function storeClaimVerdicts(
  input: StoreClaimVerdictsInput,
): Promise<number> {
  if (input.verdicts.length === 0) return 0;

  const database = input.database ?? db;

  try {
    await database
      .insert(claimEvidence)
      .values(input.verdicts)
      .onConflictDoUpdate({
        target: [claimEvidence.profileClaimId, claimEvidence.evidenceVersion],
        set: {
          verdict: sql`excluded.verdict`,
          confidence: sql`excluded.confidence`,
          rationale: sql`excluded.rationale`,
          evidenceSnapshot: sql`excluded.evidence_snapshot`,
          citedRepositoryIds: sql`excluded.cited_repository_ids`,
          citedCommitIds: sql`excluded.cited_commit_ids`,
          verdictSource: sql`excluded.verdict_source`,
          modelId: sql`excluded.model_id`,
          providerSlug: sql`excluded.provider_slug`,
          // defaultNow() fires only on insert, so without this an updated verdict
          // keeps the timestamp of the one it replaced and reads as months stale.
          adjudicatedAt: new Date(),
        },
      });
  } catch (error) {
    // A re-extraction swept the claim mid-completion. gatherClaimEvidence checks
    // first, but that window spans a model call and cannot be closed.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === POSTGRES_FOREIGN_KEY_VIOLATION
    ) {
      throw new ClaimSourceChangedError(
        "The claim was replaced while its verdict was being adjudicated",
      );
    }
    throw error;
  }

  return input.verdicts.length;
}
