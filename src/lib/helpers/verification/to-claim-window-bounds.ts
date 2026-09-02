import type { ClaimEvidenceWindow, ClaimWindowBounds } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Parsed once per pass rather than per commit: a candidate's history reaches six
// figures and every gatherer walks all of it.
/** Reduce a claim's resolved period to the numbers range checks compare against. */
export function toClaimWindowBounds(
  window: ClaimEvidenceWindow,
): ClaimWindowBounds {
  return {
    fromMs: window.fromIso === null ? null : Date.parse(window.fromIso),
    untilMs: window.untilIso === null ? null : Date.parse(window.untilIso),
    isUnbounded: window.isUnbounded,
  };
}
