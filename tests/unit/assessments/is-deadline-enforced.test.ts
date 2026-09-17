import { describe, expect, test } from "vitest";
import { ASSESSMENT_DEADLINE_ENFORCED_FROM } from "@/lib/constants/assessments";
import { isDeadlineEnforced } from "@/lib/helpers/assessments/is-deadline-enforced";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isDeadlineEnforced", () => {
  test("is true when dueAt equals the enforcement cutoff", () => {
    expect(
      isDeadlineEnforced({ dueAt: ASSESSMENT_DEADLINE_ENFORCED_FROM }),
    ).toBe(true);
  });

  test("is false one millisecond before the enforcement cutoff", () => {
    expect(
      isDeadlineEnforced({
        dueAt: new Date(ASSESSMENT_DEADLINE_ENFORCED_FROM.getTime() - 1),
      }),
    ).toBe(false);
  });
});
