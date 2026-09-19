import { describe, expect, test } from "vitest";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isInstrumentedEnvironment", () => {
  test("the workbench is instrumented", () => {
    expect(isInstrumentedEnvironment(AssessmentEnvironment.Workbench)).toBe(true);
  });

  test("an own harness is instrumented", () => {
    expect(isInstrumentedEnvironment(AssessmentEnvironment.OwnHarness)).toBe(true);
  });

  test("a local checkout is not instrumented", () => {
    expect(isInstrumentedEnvironment(AssessmentEnvironment.Local)).toBe(false);
  });
});
