import { describe, expect, test } from "vitest";
import {
  EngineeringProcessDimension,
  EvidenceKeyRejection,
} from "@/lib/enums/assessment-evals";
import { verifyEvidenceKeyCitations } from "@/lib/helpers/assessment-evals/verify-evidence-key-citations";
import type { EvidenceKeyJudgeOutput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SHOWN_COMMIT = `C:${"a".repeat(40)}`;
const SHOWN_PULL_REQUEST = "P:3";
const UNRESOLVED_COMMIT = `C:${"b".repeat(40)}`;
const UNSHOWN_COMMIT = `C:${"c".repeat(40)}`;
const MALFORMED = "P:abc";

const SHOWN_KEYS = new Set([SHOWN_COMMIT, SHOWN_PULL_REQUEST, UNRESOLVED_COMMIT]);
const UNRESOLVED_KEYS = new Set([UNRESOLVED_COMMIT]);

type Output = EvidenceKeyJudgeOutput<EngineeringProcessDimension>;

/** An answer whose dimensions and findings cite the given keys. */
function buildOutput(
  hygieneCitations: string[],
  findingCitations: string[] = [SHOWN_COMMIT],
): Output {
  return {
    level: 3,
    summary: "Steady.",
    dimensions: [
      {
        key: EngineeringProcessDimension.IncrementalProgress,
        level: 3,
        rationale: "Small steps.",
        citations: [SHOWN_COMMIT],
      },
      {
        key: EngineeringProcessDimension.CommitHygiene,
        level: 3,
        rationale: "Clear messages.",
        citations: hygieneCitations,
      },
    ],
    strengths: [{ text: "Scoped pull request.", citations: findingCitations }],
    concerns: [{ text: "One big commit.", citations: [SHOWN_PULL_REQUEST] }],
  };
}

/** Verify an answer against the fixture's shown and unresolved keys. */
function verify(output: Output) {
  return verifyEvidenceKeyCitations({
    output,
    shownKeys: SHOWN_KEYS,
    unresolvedKeys: UNRESOLVED_KEYS,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyEvidenceKeyCitations", () => {
  test("keeps an answer whose every key checks out untouched", () => {
    const output = buildOutput([SHOWN_COMMIT, SHOWN_PULL_REQUEST]);

    expect(verify(output)).toEqual({
      output,
      rejected: [],
      uncitedDimensions: [],
    });
  });

  test("rejects malformed, unshown and unresolved keys with their reasons", () => {
    const result = verify(
      buildOutput([SHOWN_COMMIT, MALFORMED, UNSHOWN_COMMIT, UNRESOLVED_COMMIT]),
    );

    expect(result.rejected).toEqual([
      { key: MALFORMED, reason: EvidenceKeyRejection.Malformed },
      { key: UNSHOWN_COMMIT, reason: EvidenceKeyRejection.NotShown },
      { key: UNRESOLVED_COMMIT, reason: EvidenceKeyRejection.Unresolved },
    ]);
    expect(result.output.dimensions[1]?.citations).toEqual([SHOWN_COMMIT]);
    expect(result.uncitedDimensions).toEqual([]);
  });

  test("reports a dimension that loses every citation", () => {
    const result = verify(buildOutput([UNSHOWN_COMMIT]));

    expect(result.uncitedDimensions).toEqual([
      EngineeringProcessDimension.CommitHygiene,
    ]);
    expect(result.output.dimensions[1]?.citations).toEqual([]);
  });

  test("drops a strength left with no valid citation", () => {
    const result = verify(buildOutput([SHOWN_COMMIT], [UNRESOLVED_COMMIT]));

    expect(result.output.strengths).toEqual([]);
    expect(result.output.concerns).toHaveLength(1);
    expect(result.uncitedDimensions).toEqual([]);
  });
});
