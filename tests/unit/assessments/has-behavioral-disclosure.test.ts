import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { hasBehavioralDisclosure } from "@/lib/helpers/assessments/has-behavioral-disclosure";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hasBehavioralDisclosure", () => {
  test("the original disclosure carries no behavioral signal", () => {
    expect(hasBehavioralDisclosure(AssessmentDisclosureVersion.V1)).toBe(false);
  });

  test("the workbench disclosure carries behavioral signal", () => {
    expect(hasBehavioralDisclosure(AssessmentDisclosureVersion.V2)).toBe(true);
  });

  test("the own-harness disclosure carries behavioral signal", () => {
    expect(hasBehavioralDisclosure(AssessmentDisclosureVersion.V3)).toBe(true);
  });

  test("the committed-capture disclosure carries behavioral signal", () => {
    expect(hasBehavioralDisclosure(AssessmentDisclosureVersion.V4)).toBe(true);
  });
});
