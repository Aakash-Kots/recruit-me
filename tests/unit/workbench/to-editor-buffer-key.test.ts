import { describe, expect, test } from "vitest";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEditorBufferKey", () => {
  test("joins the worktree id and path with a colon", () => {
    expect(toEditorBufferKey({ worktreeId: "wt_a", path: "src/index.ts" })).toBe(
      "wt_a:src/index.ts",
    );
  });

  test("keys the same path in two worktrees to two distinct buffers", () => {
    const path = "README.md";
    expect(toEditorBufferKey({ worktreeId: "wt_a", path })).not.toBe(
      toEditorBufferKey({ worktreeId: "wt_b", path }),
    );
  });
});
