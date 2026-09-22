import {
  CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY,
  CLAIM_TRIAGE_SETTLEABLE_VERDICTS,
} from "@/lib/constants/verification";
import type { DecisionChoiceAnswer } from "@/lib/schemas";
import type { ClaimTriageSettlement } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Read off the pick's own probability rather than the answer's confidence: the
// threshold asks how likely this verdict is, not how peaked the distribution is.
/** Settle a claim on the pre-screen's pick, or nothing when adjudication must decide. */
export function readClaimTriageSettlement(
  answer: DecisionChoiceAnswer,
): ClaimTriageSettlement | null {
  const verdict = CLAIM_TRIAGE_SETTLEABLE_VERDICTS.find(
    (settleable) => settleable === answer.choice,
  );
  const probability = answer.probabilities[answer.choice];

  if (verdict === undefined || probability === undefined) return null;
  if (probability < CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY) return null;
  return { verdict, probability };
}
