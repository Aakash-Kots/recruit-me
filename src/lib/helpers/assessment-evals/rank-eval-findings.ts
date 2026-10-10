import { ASSESSMENT_EVAL_LEVEL_LABELS } from "@/lib/constants/assessment-evals";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import type {
  AssessmentEvalCitationView,
  AssessmentEvalClaimView,
  AssessmentEvalDimensionView,
  RankedEvalClaim,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankEvalFindingsInput = {
  claims: readonly AssessmentEvalClaimView[];
  dimensions: readonly AssessmentEvalDimensionView[];
};

type ClaimLevels = RankedEvalClaim & {
  /** The levels of every levelled dimension citing the same evidence as the claim. */
  levels: number[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A code citation's line range or hunk varies between claims about the same
// file, so the file is what two claims share; every other citation has a key.
function toCitationIdentity(citation: AssessmentEvalCitationView): string {
  switch (citation.kind) {
    case EvalCitationKind.Code:
    case EvalCitationKind.CodeLines:
      return `path:${citation.path}`;
    default:
      return `key:${citation.key}`;
  }
}

function listClaimLevels({
  claims,
  dimensions,
}: RankEvalFindingsInput): ClaimLevels[] {
  return claims.map((claim, position) => {
    const identities = new Set(claim.citations.map(toCitationIdentity));
    return {
      position,
      claim,
      levels: dimensions
        .filter((dimension) =>
          dimension.citations.some((citation) =>
            identities.has(toCitationIdentity(citation)),
          ),
        )
        .flatMap((dimension) =>
          dimension.level === null ? [] : [dimension.level],
        ),
    };
  });
}

// Presentation only: the judge's order is kept whenever evidence ties nothing to a dimension.
/** Concerns weakest first: by the lowest level among the dimensions citing the same evidence. */
export function rankEvalConcerns(
  input: RankEvalFindingsInput,
): RankedEvalClaim[] {
  const unmatchedLevel = ASSESSMENT_EVAL_LEVEL_LABELS.length + 1;
  return listClaimLevels(input)
    .map(({ position, claim, levels }) => ({
      position,
      claim,
      rank: levels.length === 0 ? unmatchedLevel : Math.min(...levels),
    }))
    .toSorted(
      (left, right) => left.rank - right.rank || left.position - right.position,
    )
    .map(({ position, claim }) => ({ position, claim }));
}

/** Strengths strongest first: by the highest level among the dimensions citing the same evidence. */
export function rankEvalStrengths(
  input: RankEvalFindingsInput,
): RankedEvalClaim[] {
  return listClaimLevels(input)
    .map(({ position, claim, levels }) => ({
      position,
      claim,
      rank: levels.length === 0 ? 0 : Math.max(...levels),
    }))
    .toSorted(
      (left, right) => right.rank - left.rank || left.position - right.position,
    )
    .map(({ position, claim }) => ({ position, claim }));
}
