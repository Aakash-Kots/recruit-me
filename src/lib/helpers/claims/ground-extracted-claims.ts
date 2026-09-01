import {
  CLAIM_GROUNDING_MIN_RETAINED_RATIO,
  CLAIM_SOURCE_TEXT_CHAR_LIMIT,
} from "@/lib/constants/claims";
import { ClaimGroundingError } from "@/lib/errors/claims";
import type {
  ClaimGroundingInput,
  ClaimGroundingOutcome,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Casefolded and single-spaced, because PDF text layers wrap mid-sentence and a
// model that reflows a quote onto one line is quoting faithfully.
/** Reduce text to the form quotes are compared in. */
function toComparableText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Drop claims whose quote does not appear in the text the model was shown. This
 * catches hallucinated quotes and misattributed ones in the same pass, since a
 * claim filed under the wrong experience rarely quotes that experience's text.
 */
export function groundExtractedClaims(
  input: ClaimGroundingInput,
): ClaimGroundingOutcome {
  const comparableSources = new Map(
    Object.entries(input.sourceTextByExperienceId).map(([id, text]) => [
      id,
      toComparableText(text),
    ]),
  );

  const claims = input.claims.filter((claim) => {
    const quote = toComparableText(claim.sourceQuote);
    if (!quote || quote.length > CLAIM_SOURCE_TEXT_CHAR_LIMIT) return false;
    const source =
      claim.resumeExperienceId === null
        ? undefined
        : comparableSources.get(claim.resumeExperienceId);
    return source !== undefined && source.includes(quote);
  });

  // An empty result is a resume with nothing to say; a mostly-empty one is a
  // failing model. Only the second should look like success to the caller.
  const retainedRatio = claims.length / input.claims.length;
  if (
    input.claims.length > 0 &&
    retainedRatio < CLAIM_GROUNDING_MIN_RETAINED_RATIO
  ) {
    throw new ClaimGroundingError(
      `Only ${claims.length} of ${input.claims.length} claims quoted the resume text`,
    );
  }

  return { claims, droppedCount: input.claims.length - claims.length };
}
