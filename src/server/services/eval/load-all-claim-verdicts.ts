import { eq } from "drizzle-orm";
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toClaimVerdict } from "@/lib/helpers/claims/to-claim-verdict";
import type { SearchClaimVerdict } from "@/lib/types/search";
import { dbRead } from "@/server/db/client";
import { claimEvidence, profileClaim } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deliberately not loadClaimVerdicts: that one filters to a candidate shortlist
// and applies the very threshold under test, so using it to sweep the threshold
// would measure the threshold against itself.
/**
 * Every adjudicated verdict at the live evidence version, unfiltered. This is
 * the corpus the claim-relevance sweep reranks against, and it is deliberately
 * the whole of it — the sweep's value is sample size.
 */
export async function loadAllClaimVerdicts(): Promise<SearchClaimVerdict[]> {
  const rows = await dbRead
    .select({
      profileClaimId: profileClaim.id,
      candidateProfileId: profileClaim.candidateProfileId,
      claimType: profileClaim.claimType,
      statement: profileClaim.statement,
      subject: profileClaim.subject,
      normalizedSubject: profileClaim.normalizedSubject,
      verdict: claimEvidence.verdict,
      confidence: claimEvidence.confidence,
      rationale: claimEvidence.rationale,
      adjudicatedAt: claimEvidence.adjudicatedAt,
      citedRepositoryIds: claimEvidence.citedRepositoryIds,
      citedCommitIds: claimEvidence.citedCommitIds,
    })
    .from(claimEvidence)
    .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
    // Per-version unique key, so an unfiltered read would return both
    // generations side by side after a bump and double every distribution.
    .where(eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION));

  // Narrowed at the boundary, matching load-claim-verdicts: a row whose columns
  // hold a value neither enum knows is dropped rather than carried as a string.
  return rows.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType) return [];
    return [{ ...row, verdict, claimType }];
  });
}
