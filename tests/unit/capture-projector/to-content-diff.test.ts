import { describe, expect, test } from "vitest";
import { CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH } from "@/lib/constants/capture";
import { toContentDiff } from "@/lib/helpers/capture-projector/to-content-diff";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toContentDiff", () => {
  test("diffs two texts into hunks with three lines of context", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g", ""].join("\n");
    const after = before.replace("d", "D");

    const diff = toContentDiff({
      oldFileName: "old.ts",
      newFileName: "new.ts",
      before,
      after,
    });
    expect(diff).toMatchObject({ oldFileName: "old.ts", newFileName: "new.ts" });
    expect(diff?.hunks).toEqual([
      expect.objectContaining({
        oldStart: 1,
        lines: [" a", " b", " c", "-d", "+D", " e", " f", " g"],
      }),
    ]);
  });

  test("a diff past the edit cap is null", () => {
    const lines = CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH + 1;
    const before = Array.from({ length: lines }, (_, index) => `a${index}`).join(
      "\n",
    );
    const after = Array.from({ length: lines }, (_, index) => `b${index}`).join(
      "\n",
    );

    expect(
      toContentDiff({ oldFileName: "f", newFileName: "f", before, after }),
    ).toBeNull();
  });
});
