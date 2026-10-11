import {
  CRITERIA_HEALTH_MAX_FLAGS,
  CRITERIA_HEALTH_MET_SHARE,
  CRITERIA_HEALTH_MIN_CANDIDATES,
  CRITERIA_HEALTH_MISSED_SHARE,
} from "@/lib/constants/ranking";
import { CriteriaHealthKind } from "@/lib/enums/ranking";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import type {
  CohortCandidateInput,
  CriteriaHealthFlag,
} from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTED_VERDICTS: readonly CriterionVerdict[] = [
  CriterionVerdict.Met,
  CriterionVerdict.PartlyMet,
  CriterionVerdict.Missed,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Grouped by text, not id: a brief edit re-ids its criteria, and the same words
// on two versions are the same ask. Not applicable and unverified say nothing
// about whether the criterion is reachable, so they leave the denominator.
/** Criteria nearly every candidate missed, or nearly every one met, most-missed first. */
export function findCriteriaHealthFlags(
  candidates: readonly CohortCandidateInput[],
): CriteriaHealthFlag[] {
  const verdictsByText = Map.groupBy(
    candidates
      .flatMap((candidate) => candidate.criterionVerdicts)
      .filter((entry) => COUNTED_VERDICTS.includes(entry.verdict)),
    (entry) => entry.text,
  );

  return [...verdictsByText.entries()]
    .flatMap(([text, verdicts]): CriteriaHealthFlag[] => {
      const countedCount = verdicts.length;
      if (countedCount < CRITERIA_HEALTH_MIN_CANDIDATES) return [];
      const missedCount = verdicts.filter(
        (entry) => entry.verdict === CriterionVerdict.Missed,
      ).length;
      const metCount = verdicts.filter(
        (entry) => entry.verdict === CriterionVerdict.Met,
      ).length;
      const base = { text, countedCount, metCount, missedCount };
      if (missedCount / countedCount >= CRITERIA_HEALTH_MISSED_SHARE) {
        return [{ ...base, kind: CriteriaHealthKind.MostlyMissed }];
      }
      if (metCount / countedCount >= CRITERIA_HEALTH_MET_SHARE) {
        return [{ ...base, kind: CriteriaHealthKind.MostlyMet }];
      }
      return [];
    })
    .toSorted(
      (left, right) =>
        right.missedCount / right.countedCount -
          left.missedCount / left.countedCount ||
        left.text.localeCompare(right.text),
    )
    .slice(0, CRITERIA_HEALTH_MAX_FLAGS);
}
