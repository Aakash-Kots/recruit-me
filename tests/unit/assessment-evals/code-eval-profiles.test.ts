import { describe, expect, test } from "vitest";
import { CODE_DIMENSION_DEFINITIONS } from "@/lib/constants/assessment-evals";
import { CODE_REVIEW_SCOPE_DIFF_PATH } from "@/lib/constants/code-review";
import {
  CODE_EVAL_PROFILE_DIMENSION_COUNT,
  CODE_EVAL_PROFILES,
} from "@/lib/constants/code-eval-profiles";
import { CodeDimension } from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("CODE_EVAL_PROFILES", () => {
  test.each(Object.values(CodeTaskType))(
    "the %s profile grades four distinct dimensions whose weights sum to 100",
    (codeTaskType) => {
      const { dimensions } = CODE_EVAL_PROFILES[codeTaskType];
      const keys = dimensions.map(({ key }) => key);
      expect(dimensions).toHaveLength(CODE_EVAL_PROFILE_DIMENSION_COUNT);
      expect(new Set(keys).size).toBe(keys.length);
      expect(
        dimensions.reduce((sum, { weightPercent }) => sum + weightPercent, 0),
      ).toBe(100);
    },
  );

  test.each(Object.values(CodeTaskType))(
    "the %s profile lists its dimensions heaviest first",
    (codeTaskType) => {
      const weights = CODE_EVAL_PROFILES[codeTaskType].dimensions.map(
        ({ weightPercent }) => weightPercent,
      );
      expect(weights).toEqual([...weights].sort((a, b) => b - a));
    },
  );

  test("every catalog dimension has a label and five level descriptors", () => {
    for (const key of Object.values(CodeDimension)) {
      const definition = CODE_DIMENSION_DEFINITIONS[key];
      expect(definition.key).toBe(key);
      expect(definition.label).not.toBe("");
      expect(definition.levelDescriptors).toHaveLength(5);
    }
  });

  test("General keeps today's dimensions, weighted evenly, and today's procedure", () => {
    const general = CODE_EVAL_PROFILES[CodeTaskType.General];
    expect(general.dimensions).toEqual([
      { key: CodeDimension.StructureAndDesign, weightPercent: 25 },
      { key: CodeDimension.Readability, weightPercent: 25 },
      { key: CodeDimension.ErrorHandling, weightPercent: 25 },
      { key: CodeDimension.Testing, weightPercent: 25 },
    ]);
    expect(general.procedure).toBe(
      `Start from ${CODE_REVIEW_SCOPE_DIFF_PATH}, the diff of what they changed, then read whole files, callers and tests to judge it in context.`,
    );
    expect(general.calibration).toEqual([]);
    expect(general.referenceGuide).toEqual([]);
  });
});
