import type { ClaimWindowBounds } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unbounded claim puts everything in range. Inventing a period for a claim
// the resume never dated is how a false `contradicted` gets manufactured.
/** Whether a commit falls inside the period a claim asserted. */
export function isWithinClaimWindow(
  authoredAtMs: number,
  bounds: ClaimWindowBounds,
): boolean {
  if (bounds.isUnbounded) return true;
  if (bounds.fromMs !== null && authoredAtMs < bounds.fromMs) return false;
  if (bounds.untilMs !== null && authoredAtMs > bounds.untilMs) return false;
  return true;
}
