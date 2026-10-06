import { describe, expect, test } from "vitest";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { CodeTaskType } from "@/lib/enums/assessments";
import { ValidationError } from "@/lib/errors/common";
import { computeCodeEvalLevel } from "@/lib/helpers/assessment-evals/compute-code-eval-level";
import type {
  CodeEvalLevelDimension,
  CodeEvalProfile,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LEVELS = [1, 2, 3, 4, 5];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Grades a profile's dimensions in order with the given levels. */
function graded(
  profile: CodeEvalProfile,
  levels: readonly number[],
): CodeEvalLevelDimension[] {
  return profile.dimensions.map(({ key }, index) => ({
    key,
    level: levels[index] ?? 0,
  }));
}

/** Every way to grade four dimensions on the 1–5 scale. */
function everyGrading(): number[][] {
  return LEVELS.flatMap((a) =>
    LEVELS.flatMap((b) =>
      LEVELS.flatMap((c) => LEVELS.map((d) => [a, b, c, d])),
    ),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeCodeEvalLevel", () => {
  const general = CODE_EVAL_PROFILES[CodeTaskType.General];

  test("rounds an even mean's half up", () => {
    expect(
      computeCodeEvalLevel({
        dimensions: graded(general, [4, 4, 3, 3]),
        profile: general,
      }),
    ).toBe(4);
  });

  test("rounds below the half down", () => {
    expect(
      computeCodeEvalLevel({
        dimensions: graded(general, [4, 3, 3, 3]),
        profile: general,
      }),
    ).toBe(3);
  });

  test("weights a bug fix's diagnosis most", () => {
    const bugFix = CODE_EVAL_PROFILES[CodeTaskType.BugFix];
    expect(
      computeCodeEvalLevel({
        dimensions: graded(bugFix, [5, 2, 2, 2]),
        profile: bugFix,
      }),
    ).toBe(3);
  });

  test("ignores the order the dimensions arrive in", () => {
    const bugFix = CODE_EVAL_PROFILES[CodeTaskType.BugFix];
    expect(
      computeCodeEvalLevel({
        dimensions: graded(bugFix, [5, 2, 2, 2]).reverse(),
        profile: bugFix,
      }),
    ).toBe(3);
  });

  test("throws when a profile dimension has no level", () => {
    expect(() =>
      computeCodeEvalLevel({
        dimensions: graded(general, [4, 4, 4, 4]).slice(1),
        profile: general,
      }),
    ).toThrow(ValidationError);
  });

  test.each(Object.values(CodeTaskType))(
    "always lands between the lowest and highest %s dimension level",
    (codeTaskType) => {
      const profile = CODE_EVAL_PROFILES[codeTaskType];
      for (const levels of everyGrading()) {
        const level = computeCodeEvalLevel({
          dimensions: graded(profile, levels),
          profile,
        });
        expect(level).toBeGreaterThanOrEqual(Math.min(...levels));
        expect(level).toBeLessThanOrEqual(Math.max(...levels));
      }
    },
  );
});
