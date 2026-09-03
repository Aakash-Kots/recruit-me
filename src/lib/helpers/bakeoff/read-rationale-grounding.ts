import { BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH } from "@/lib/constants/bakeoff";
import type { ClaimEvidenceRepository } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RationaleGroundingInput = {
  rationale: string;
  /** Only the repositories the verdict actually cited. */
  citedRepositories: ClaimEvidenceRepository[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Split a string into lowercase alphanumeric words long enough to be a signal. */
function toMatchableTokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole tokens rather than substrings: `includes` would let the `api` in
// `acme/api-gateway` match the word "capability", and this exists to catch a
// rationale that cites row three and then discusses something else.
/**
 * Say whether a rationale names any repository it cited. Commits are excluded
 * because a commit has no name a rationale could echo back.
 */
export function readRationaleGrounding(
  input: RationaleGroundingInput,
): boolean {
  if (input.citedRepositories.length === 0) return false;

  const rationaleTokens = new Set(toMatchableTokens(input.rationale));

  return input.citedRepositories.some((repository) =>
    toMatchableTokens(repository.nameWithOwner).some((token) =>
      rationaleTokens.has(token),
    ),
  );
}
