import { describe, expect, test } from "vitest";
import { isEmptySubmission } from "@/lib/helpers/assessments/is-empty-submission";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASELINE_SHA = "aaa1234def5678abc1234def5678abc1234def56";
const CANDIDATE_SHA = "bbb1234def5678abc1234def5678abc1234def56";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isEmptySubmission", () => {
  test("is empty when the submitted head is the baseline", () => {
    expect(
      isEmptySubmission({
        submissionHeadSha: BASELINE_SHA,
        baselineSha: BASELINE_SHA,
      }),
    ).toBe(true);
  });

  test("is not empty when the candidate pushed past the baseline", () => {
    expect(
      isEmptySubmission({
        submissionHeadSha: CANDIDATE_SHA,
        baselineSha: BASELINE_SHA,
      }),
    ).toBe(false);
  });

  test("is not empty when the baseline is unknown", () => {
    expect(
      isEmptySubmission({
        submissionHeadSha: CANDIDATE_SHA,
        baselineSha: null,
      }),
    ).toBe(false);
  });

  test("is not empty before anything was submitted", () => {
    expect(
      isEmptySubmission({ submissionHeadSha: null, baselineSha: null }),
    ).toBe(false);
  });
});
