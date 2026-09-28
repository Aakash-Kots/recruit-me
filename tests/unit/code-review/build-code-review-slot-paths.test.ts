import { describe, expect, test } from "vitest";
import { CODE_REVIEW_ROOT } from "@/lib/constants/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCodeReviewSlotPaths", () => {
  test("keys every path on the slot index under the review root", () => {
    const paths = buildCodeReviewSlotPaths(3);

    expect(paths.root).toBe(`${CODE_REVIEW_ROOT}/3`);
    expect(paths.repo).toBe(`${CODE_REVIEW_ROOT}/3/repo`);
    expect(paths.outcomeFile).toBe(`${CODE_REVIEW_ROOT}/3/out/outcome.json`);
  });

  test("keeps the job and answer files outside the repo the agent reads", () => {
    const paths = buildCodeReviewSlotPaths(0);
    const files = [
      paths.jobFile,
      paths.systemFile,
      paths.reportFile,
      paths.citedFilesFile,
      paths.outcomeFile,
    ];

    expect(files.every((file) => !file.startsWith(`${paths.repo}/`))).toBe(true);
    expect(paths.quarantine.startsWith(`${paths.repo}/`)).toBe(false);
  });

  test("roots at a given directory for a local run", () => {
    expect(buildCodeReviewSlotPaths(1, "/tmp/spike").repo).toBe("/tmp/spike/1/repo");
  });
});
