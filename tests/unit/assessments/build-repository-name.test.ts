import { describe, expect, test } from "vitest";
import { buildAssessmentRepositoryName } from "@/lib/helpers/assessments/build-repository-name";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAssessmentRepositoryName", () => {
  test("joins a slugged brief, login, and the id's first eight hex chars", () => {
    expect(
      buildAssessmentRepositoryName({
        briefTitle: "Payments API Take-Home",
        candidateLogin: "octocat",
        assessmentId: "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
      }),
    ).toBe("payments-api-take-home-octocat-1a2b3c4d");
  });

  test("is deterministic: identical inputs give identical names", () => {
    const input = {
      briefTitle: "Widget",
      candidateLogin: "dev",
      assessmentId: "abcdef01-2345-6789-abcd-ef0123456789",
    };
    expect(buildAssessmentRepositoryName(input)).toBe(
      buildAssessmentRepositoryName(input),
    );
  });

  test("collapses runs of punctuation and trims stray separators", () => {
    expect(
      buildAssessmentRepositoryName({
        briefTitle: "  C++ / Rust!!  ",
        candidateLogin: "a-b",
        assessmentId: "00000000-0000-0000-0000-000000000000",
      }),
    ).toBe("c-rust-a-b-00000000");
  });

  test("caps the brief slug at forty characters", () => {
    const name = buildAssessmentRepositoryName({
      briefTitle: "x".repeat(100),
      candidateLogin: "y",
      assessmentId: "deadbeef-0000-0000-0000-000000000000",
    });
    expect(name).toBe(`${"x".repeat(40)}-y-deadbeef`);
  });

  test("drops empty parts rather than leaving a leading separator", () => {
    expect(
      buildAssessmentRepositoryName({
        briefTitle: "!!!",
        candidateLogin: "octocat",
        assessmentId: "12345678-0000-0000-0000-000000000000",
      }),
    ).toBe("octocat-12345678");
  });
});
