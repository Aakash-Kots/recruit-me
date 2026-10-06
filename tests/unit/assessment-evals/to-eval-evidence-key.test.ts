import { describe, expect, test } from "vitest";
import {
  AssessmentEvalMilestone,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import {
  parseEvalEvidenceKey,
  toEvalEvidenceKey,
} from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import type { EvalEvidenceRef } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const ROUND_TRIP_REFS: EvalEvidenceRef[] = [
  { kind: EvalEvidenceKind.Commit, sha: "a".repeat(40) },
  { kind: EvalEvidenceKind.PullRequest, number: 12 },
  {
    kind: EvalEvidenceKind.Milestone,
    milestone: AssessmentEvalMilestone.Started,
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEvalEvidenceKey", () => {
  test.each(ROUND_TRIP_REFS)("round-trips a $kind ref", (ref) => {
    expect(parseEvalEvidenceKey(toEvalEvidenceKey(ref))).toEqual(ref);
  });

  test("spells each kind with its own prefix", () => {
    expect(
      toEvalEvidenceKey({ kind: EvalEvidenceKind.Commit, sha: "abc1234" }),
    ).toBe("C:abc1234");
    expect(
      toEvalEvidenceKey({ kind: EvalEvidenceKind.PullRequest, number: 3 }),
    ).toBe("P:3");
    expect(
      toEvalEvidenceKey({
        kind: EvalEvidenceKind.Milestone,
        milestone: AssessmentEvalMilestone.Due,
      }),
    ).toBe("T:due");
  });
});

describe("parseEvalEvidenceKey", () => {
  test.each(["E:evt_1", "M:ses_1#4", "O:3.2"])(
    "no longer parses the retired %s key",
    (key) => {
      expect(parseEvalEvidenceKey(key)).toBeNull();
    },
  );

  test.each(["T:lunch", "P:abc", "P:", "P:0", "P:07", "X:1", "C:"])(
    "rejects %s as malformed",
    (key) => {
      expect(parseEvalEvidenceKey(key)).toBeNull();
    },
  );
});
