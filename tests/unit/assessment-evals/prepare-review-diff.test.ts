import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_MAX_DIFF_CHARS } from "@/lib/constants/assessment-evals";
import { ReviewDiffFileStatus } from "@/lib/enums/assessment-evals";
import { prepareReviewDiff } from "@/lib/helpers/assessment-evals/prepare-review-diff";
import type { ReviewDiffFile } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

function buildFile(path: string, patchChars: number): ReviewDiffFile {
  return {
    path,
    previousPath: null,
    status: ReviewDiffFileStatus.Modified,
    patch: `@@ -1 +1 @@\n+${"x".repeat(Math.max(0, patchChars - 13))}`,
    additions: 1,
    deletions: 0,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("prepareReviewDiff", () => {
  test("lists lockfiles, build output, minified bundles and images as ignored", () => {
    const prepared = prepareReviewDiff({
      files: [
        buildFile("bun.lock", 100),
        buildFile("dist/index.js", 100),
        buildFile("public/vendor.min.js", 100),
        buildFile("public/logo.png", 100),
        buildFile("src/index.ts", 100),
      ],
      isFileCapReached: false,
    });
    expect(prepared.ignoredPaths).toEqual([
      "bun.lock",
      "dist/index.js",
      "public/vendor.min.js",
      "public/logo.png",
    ]);
    expect(prepared.reviewedFiles.map((file) => file.path)).toEqual(["src/index.ts"]);
  });

  test("lists removals, pure renames and missing patches by name only", () => {
    const prepared = prepareReviewDiff({
      files: [
        { ...buildFile("src/old.ts", 50), status: ReviewDiffFileStatus.Removed },
        {
          ...buildFile("src/moved.ts", 0),
          status: ReviewDiffFileStatus.Renamed,
          previousPath: "src/was.ts",
          patch: null,
          additions: 0,
        },
        { ...buildFile("src/huge.ts", 0), patch: null },
      ],
      isFileCapReached: false,
    });
    expect(prepared.nameOnlyPaths).toEqual(["src/old.ts", "src/moved.ts", "src/huge.ts"]);
    expect(prepared.unreviewedPaths).toEqual(["src/huge.ts"]);
    expect(prepared.reviewedFiles).toEqual([]);
    expect(prepared.wasTruncated).toBe(true);
  });

  test("takes files smallest first, breaking ties by path", () => {
    const prepared = prepareReviewDiff({
      files: [
        buildFile("src/c.ts", 300),
        buildFile("src/b.ts", 100),
        buildFile("src/a.ts", 100),
      ],
      isFileCapReached: false,
    });
    expect(prepared.reviewedFiles.map((file) => file.path)).toEqual([
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
    ]);
    expect(prepared.wasTruncated).toBe(false);
  });

  test("leaves the file that would cross the budget and everything after it unreviewed, never split", () => {
    const half = Math.floor(ASSESSMENT_EVAL_MAX_DIFF_CHARS / 2);
    const prepared = prepareReviewDiff({
      files: [
        buildFile("src/a.ts", half),
        buildFile("src/b.ts", half + 10),
        buildFile("src/c.ts", half + 20),
      ],
      isFileCapReached: false,
    });
    expect(prepared.reviewedFiles.map((file) => file.path)).toEqual(["src/a.ts"]);
    expect(prepared.reviewedFiles[0]?.patch).toHaveLength(half);
    expect(prepared.unreviewedPaths).toEqual(["src/b.ts", "src/c.ts"]);
    expect(prepared.reviewedChars).toBe(half);
    expect(prepared.wasTruncated).toBe(true);
  });

  test("the file cap alone marks the diff truncated", () => {
    const prepared = prepareReviewDiff({
      files: [buildFile("src/a.ts", 100)],
      isFileCapReached: true,
    });
    expect(prepared.unreviewedPaths).toEqual([]);
    expect(prepared.wasTruncated).toBe(true);
  });

  test("leaves nothing reviewable when every file is ignored", () => {
    const prepared = prepareReviewDiff({
      files: [buildFile("package-lock.json", 100), buildFile("go.sum", 100)],
      isFileCapReached: false,
    });
    expect(prepared.reviewedFiles).toHaveLength(0);
    expect(prepared.reviewedChars).toBe(0);
  });
});
