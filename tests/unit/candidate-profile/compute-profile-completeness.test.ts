import { describe, expect, test } from "vitest";
import { computeProfileCompleteness } from "@/lib/helpers/candidate-profile/compute-profile-completeness";
import type { ProfileCompletenessSignals } from "@/lib/types/candidate-profile";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOTHING_DONE: ProfileCompletenessSignals = {
  hasGithubConnection: false,
  hasActiveResume: false,
  hasSkills: false,
  hasEducation: false,
  isSearchable: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeProfileCompleteness", () => {
  test("reports zero progress when no signal is present", () => {
    const result = computeProfileCompleteness(NOTHING_DONE);

    expect(result.completedCount).toBe(0);
    expect(result.percentComplete).toBe(0);
    expect(result.steps).toHaveLength(result.totalCount);
    expect(result.steps.every((step) => !step.isComplete)).toBe(true);
  });

  test("reports full progress when every signal is present", () => {
    const result = computeProfileCompleteness({
      hasGithubConnection: true,
      hasActiveResume: true,
      hasSkills: true,
      hasEducation: true,
      isSearchable: true,
    });

    expect(result.completedCount).toBe(result.totalCount);
    expect(result.percentComplete).toBe(100);
    expect(result.steps.every((step) => step.isComplete)).toBe(true);
  });

  test("counts and rounds a partial completion", () => {
    const result = computeProfileCompleteness({
      ...NOTHING_DONE,
      hasGithubConnection: true,
      hasActiveResume: true,
    });

    expect(result.completedCount).toBe(2);
    // Two of five steps rounds 40% to a whole number.
    expect(result.percentComplete).toBe(40);
  });
});
