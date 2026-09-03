import { BAKEOFF_CONFUSION_VERDICTS } from "@/lib/constants/bakeoff";
import type { ClaimVerdict } from "@/lib/enums/claims";
import type {
  BakeoffFixtureOutcome,
  BakeoffVerdictConfusion,
} from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Raw observation, so acceptableVerdicts is deliberately not consulted: folding
// tolerance in would make the corroborated-versus-partial cell unreadable, and
// every metric wanting leniency applies it downstream.
/**
 * Count each arm's produced verdicts against the ground truth, over all five.
 * Fixtures that produced no answer are excluded rather than counted as a miss.
 */
export function computeVerdictConfusion(
  outcomes: BakeoffFixtureOutcome[],
): BakeoffVerdictConfusion {
  // Every cell seeded, because an absent key and a zero are different answers to
  // a reader of the run file.
  const confusion = Object.fromEntries(
    BAKEOFF_CONFUSION_VERDICTS.map((expected) => [
      expected,
      Object.fromEntries(
        BAKEOFF_CONFUSION_VERDICTS.map((produced) => [produced, 0]),
      ),
    ]),
  ) as BakeoffVerdictConfusion;

  return outcomes.reduce<BakeoffVerdictConfusion>((matrix, outcome) => {
    if (outcome.call === null) return matrix;

    const expected: ClaimVerdict = outcome.expectedVerdict;
    const produced: ClaimVerdict = outcome.call.verdict;

    return {
      ...matrix,
      [expected]: {
        ...matrix[expected],
        [produced]: matrix[expected][produced] + 1,
      },
    };
  }, confusion);
}
