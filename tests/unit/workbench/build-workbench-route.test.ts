import { describe, expect, test } from "vitest";
import { buildWorkbenchRoute } from "@/lib/helpers/routes/build-workbench-route";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkbenchRoute", () => {
  test("hangs the workbench off the assessment's own detail path", () => {
    expect(buildWorkbenchRoute({ assessmentId: "asm_1" })).toBe(
      "/dashboard/assessments/asm_1/workbench",
    );
  });

  test("an id carrying a slash cannot escape the assessment segment", () => {
    expect(buildWorkbenchRoute({ assessmentId: "asm/../other" })).toBe(
      "/dashboard/assessments/asm%2F..%2Fother/workbench",
    );
  });
});
