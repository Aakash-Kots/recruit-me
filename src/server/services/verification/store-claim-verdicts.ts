import { sql } from "drizzle-orm";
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
        modelId: sql`excluded.model_id`,
        providerSlug: sql`excluded.provider_slug`,
        // defaultNow() fires only on insert, so without this an updated verdict
        // keeps the timestamp of the one it replaced and reads as months stale.
        adjudicatedAt: new Date(),
      },
    });

  return input.verdicts.length;
}
