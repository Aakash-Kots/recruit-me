import { describe, expect, test } from "vitest";
import { SuccessCriterionLintKind } from "@/lib/enums/success-criteria";
import { lintSuccessCriterion } from "@/lib/helpers/assessments/lint-success-criterion";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("lintSuccessCriterion", () => {
  test.each([
    "Code is clean and readable",
    "Follows best practices for the framework",
    "The service layer is well-tested end to end",
    "Handlers are idiomatic Go throughout",
  ])("reads %j as a quality statement", (text) => {
    expect(lintSuccessCriterion(text)).toBe(
      SuccessCriterionLintKind.QualityStatement,
    );
  });

  test.each([
    "The importer handles errors properly",
    "Search works well on large inputs",
    "Uploads behave as expected under load",
  ])("reads %j as vague", (text) => {
    expect(lintSuccessCriterion(text)).toBe(SuccessCriterionLintKind.Vague);
  });

  test("reads a criterion under the minimum word count as vague", () => {
    expect(lintSuccessCriterion("Login works")).toBe(
      SuccessCriterionLintKind.Vague,
    );
  });

  test("reads quality before vague when a sentence has both", () => {
    expect(lintSuccessCriterion("Code is clean and works well")).toBe(
      SuccessCriterionLintKind.QualityStatement,
    );
  });

  test("matches whole words only", () => {
    expect(
      lintSuccessCriterion("Adds a cleanup job that removes expired sessions"),
    ).toBeNull();
    expect(
      lintSuccessCriterion("Flags unreadable uploads with a clear error"),
    ).toBeNull();
  });

  test("passes a real outcome and blank text", () => {
    expect(
      lintSuccessCriterion("Adds rate limiting to the login route"),
    ).toBeNull();
    expect(lintSuccessCriterion("   ")).toBeNull();
  });
});
