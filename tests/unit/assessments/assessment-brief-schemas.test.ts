import { describe, expect, test } from "vitest";
import { ASSESSMENT_RUBRIC_MAX_CRITERIA } from "@/lib/constants/assessments";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  updateBriefSchema,
  updateRubricSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CRITERION = {
  id: null,
  title: "Tests",
  description: "Do the tests exercise the behaviour that matters?",
  weight: 1,
};

const BRIEF = {
  organizationId: "org-1",
  briefId: "brief-1",
  title: "Build a rate limiter",
  body: "",
  expectedHours: 4,
  deadlineDays: 7,
  environment: AssessmentEnvironment.Local,
  stackTags: ["typescript"],
  templateRepositoryFullName: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRubricSchema", () => {
  test("accepts a criterion that does not exist yet", () => {
    expect(
      updateRubricSchema.safeParse({
        organizationId: "org-1",
        briefId: "brief-1",
        criteria: [CRITERION],
      }).success,
    ).toBe(true);
  });

  test("refuses a rubric with nothing in it", () => {
    expect(
      updateRubricSchema.safeParse({
        organizationId: "org-1",
        briefId: "brief-1",
        criteria: [],
      }).success,
    ).toBe(false);
  });

  test("refuses weights at or below zero", () => {
    for (const weight of [0, -1]) {
      expect(
        updateRubricSchema.safeParse({
          organizationId: "org-1",
          briefId: "brief-1",
          criteria: [{ ...CRITERION, weight }],
        }).success,
      ).toBe(false);
    }
  });

  test("refuses more criteria than a reviewer can hold", () => {
    expect(
      updateRubricSchema.safeParse({
        organizationId: "org-1",
        briefId: "brief-1",
        criteria: Array.from(
          { length: ASSESSMENT_RUBRIC_MAX_CRITERIA + 1 },
          () => CRITERION,
        ),
      }).success,
    ).toBe(false);
  });
});

describe("updateBriefSchema", () => {
  test("accepts a draft with nothing written yet", () => {
    expect(updateBriefSchema.safeParse(BRIEF).success).toBe(true);
  });

  test("accepts the repository names GitHub allows", () => {
    for (const fullName of [
      "acme/take-home",
      "acme/foo.github.io",
      "acme/foo_bar",
    ]) {
      expect(
        updateBriefSchema.safeParse({
          ...BRIEF,
          templateRepositoryFullName: fullName,
        }).success,
      ).toBe(true);
    }
  });

  test("refuses anything that is not owner/name", () => {
    for (const fullName of [
      "acme",
      "acme/",
      "/repo",
      "acme/x/y",
      "https://github.com/acme/x",
      "acme/x y",
    ]) {
      expect(
        updateBriefSchema.safeParse({
          ...BRIEF,
          templateRepositoryFullName: fullName,
        }).success,
      ).toBe(false);
    }
  });

  test("refuses expectations outside their range", () => {
    expect(
      updateBriefSchema.safeParse({ ...BRIEF, expectedHours: 0 }).success,
    ).toBe(false);
    expect(
      updateBriefSchema.safeParse({ ...BRIEF, expectedHours: 41 }).success,
    ).toBe(false);
    expect(
      updateBriefSchema.safeParse({ ...BRIEF, deadlineDays: 0 }).success,
    ).toBe(false);
  });
});
