import type { SearchTerminalVerdict } from "@/lib/schemas";
import type { SearchClaimVerdict } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Narrow one adjudicated verdict to the fields a card renders. */
export function toSearchTerminalVerdict(
  verdict: SearchClaimVerdict,
): SearchTerminalVerdict {
  return {
    profileClaimId: verdict.profileClaimId,
    claimType: verdict.claimType,
    statement: verdict.statement,
    subject: verdict.subject,
    verdict: verdict.verdict,
    confidence: verdict.confidence,
    rationale: verdict.rationale,
    // A Date survives JSON in neither direction, so it is a string on the wire.
    adjudicatedAt: verdict.adjudicatedAt.toISOString(),
  };
}
