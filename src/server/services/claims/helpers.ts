import { createHash } from "node:crypto";
import type { ClaimSourceKind, ClaimType } from "@/lib/enums/claims";
import type { ResolvedClaim } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimIdentityInput = {
  sourceKind: ClaimSourceKind;
  claimType: ClaimType;
  normalizedSubject: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Exactly the fields a gatherer reads: the type picks the gatherer, the subject
// is the join key, and the window drives the in-range split. Two claims agreeing
// on all of them would be handed identical evidence and adjudicate identically.
//
// A JSON tuple rather than a joined string, so a subject containing a separator
// cannot alias onto a different claim, and dates at day granularity because
// toResumeDate only ever emits UTC midnight.
/** Derive the natural key that survives a resume re-parse. */
export function buildClaimContentHash(input: ClaimIdentityInput): string {
  const preimage = JSON.stringify([
    input.sourceKind,
    input.claimType,
    input.normalizedSubject,
    input.assertedFrom?.toISOString().slice(0, 10) ?? null,
    input.assertedUntil?.toISOString().slice(0, 10) ?? null,
    input.isCurrent,
  ]);

  return createHash("sha256").update(preimage).digest("hex");
}

/** Collapse claims that would adjudicate identically, keeping the first. */
export function toDistinctClaims(claims: ResolvedClaim[]): ResolvedClaim[] {
  const seen = new Set<string>();
  return claims.filter((claim) => {
    if (seen.has(claim.contentHash)) return false;
    seen.add(claim.contentHash);
    return true;
  });
}
