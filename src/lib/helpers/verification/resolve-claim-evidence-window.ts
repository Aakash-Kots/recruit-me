import type { ClaimEvidenceWindow, VerifiableClaim } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveClaimEvidenceWindowInput = {
  claim: VerifiableClaim;
  gatheredAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_MONTH = 30.44 * 24 * 60 * 60 * 1_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Resolve a claim's open ends into the period in-range counting uses. A claim
 * with no dates stays unbounded rather than acquiring an invented window, which
 * is how a false `contradicted` would be manufactured.
 */
export function resolveClaimEvidenceWindow(
  input: ResolveClaimEvidenceWindowInput,
): ClaimEvidenceWindow {
  const { assertedFrom, assertedUntil, isCurrent } = input.claim;

  // An ongoing role runs to now; a dated one ends where the resume says.
  const until = assertedUntil ?? (isCurrent ? input.gatheredAt : null);
  const isUnbounded = assertedFrom === null && until === null;

  const monthCount =
    assertedFrom && until
      ? Math.max(
          1,
          Math.round(
            (until.getTime() - assertedFrom.getTime()) / MILLISECONDS_PER_MONTH,
          ),
        )
      : null;

  return {
    fromIso: assertedFrom?.toISOString() ?? null,
    untilIso: until?.toISOString() ?? null,
    isUnbounded,
    isOpenEnded: assertedUntil === null && isCurrent,
    monthCount,
  };
}
