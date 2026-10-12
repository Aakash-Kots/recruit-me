import { describe, expect, test } from "vitest";
import { CriteriaHealthKind } from "@/lib/enums/ranking";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { findCriteriaHealthFlags } from "@/lib/helpers/ranking/find-criteria-health-flags";
import type { CohortCandidateInput } from "@/lib/types/ranking";
import { buildCohortCandidate } from "./_build-cohort-candidate";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One candidate per verdict, each judged on the same criterion text. */
function buildVerdicts(
  text: string,
  verdicts: readonly CriterionVerdict[],
): CohortCandidateInput[] {
  return verdicts.map((verdict, index) =>
    buildCohortCandidate({
      id: `${text}-${index}`,
      criterionVerdicts: [{ text, verdict }],
    }),
  );
}

function repeat(verdict: CriterionVerdict, count: number): CriterionVerdict[] {
  return Array.from({ length: count }, () => verdict);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findCriteriaHealthFlags", () => {
  test("flags a criterion missed by at least 90%", () => {
    const flags = findCriteriaHealthFlags(
      buildVerdicts("Handles retries", [
        ...repeat(CriterionVerdict.Missed, 9),
        CriterionVerdict.Met,
      ]),
    );
    expect(flags).toEqual([
      {
        text: "Handles retries",
        kind: CriteriaHealthKind.MostlyMissed,
        countedCount: 10,
        metCount: 1,
        missedCount: 9,
      },
    ]);
  });

  test("flags a criterion met by at least 95%, and not one met by less", () => {
    const easy = buildVerdicts("Has a README", [
      ...repeat(CriterionVerdict.Met, 19),
      CriterionVerdict.PartlyMet,
    ]);
    const fair = buildVerdicts("Adds tests", [
      ...repeat(CriterionVerdict.Met, 9),
      CriterionVerdict.PartlyMet,
    ]);
    const flags = findCriteriaHealthFlags([...easy, ...fair]);
    expect(flags.map((flag) => [flag.text, flag.kind])).toEqual([
      ["Has a README", CriteriaHealthKind.MostlyMet],
    ]);
  });

  test("needs at least five counted verdicts", () => {
    expect(
      findCriteriaHealthFlags(
        buildVerdicts("Handles retries", repeat(CriterionVerdict.Missed, 4)),
      ),
    ).toEqual([]);
  });

  test("not applicable and unverified leave the denominator", () => {
    const flags = findCriteriaHealthFlags(
      buildVerdicts("Handles retries", [
        ...repeat(CriterionVerdict.Missed, 5),
        ...repeat(CriterionVerdict.NotApplicable, 3),
        ...repeat(CriterionVerdict.Unverified, 3),
      ]),
    );
    expect(flags[0]?.countedCount).toBe(5);
    expect(flags[0]?.kind).toBe(CriteriaHealthKind.MostlyMissed);
  });

  test("returns at most three, most-missed first", () => {
    const flags = findCriteriaHealthFlags([
      ...buildVerdicts("Met by all", repeat(CriterionVerdict.Met, 5)),
      ...buildVerdicts("Missed by 9 of 10", [
        ...repeat(CriterionVerdict.Missed, 9),
        CriterionVerdict.PartlyMet,
      ]),
      ...buildVerdicts("Missed by all", repeat(CriterionVerdict.Missed, 5)),
      ...buildVerdicts(
        "Also missed by all",
        repeat(CriterionVerdict.Missed, 6),
      ),
    ]);
    expect(flags.map((flag) => flag.text)).toEqual([
      "Also missed by all",
      "Missed by all",
      "Missed by 9 of 10",
    ]);
  });
});
