import { describe, expect, test } from "vitest";
import { WorktreeBindingKind } from "@/lib/enums/harness";
import { resolveWorktreeBinding } from "@/lib/helpers/harness/resolve-worktree-binding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KEY_A = "a".repeat(64);
const KEY_B = `${"b".repeat(8)}${"0".repeat(56)}`;
const KEY_B_SIBLING = `${"b".repeat(8)}${"1".repeat(56)}`;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveWorktreeBinding", () => {
  test("a key already on a row binds to that row", () => {
    expect(
      resolveWorktreeBinding({
        worktreeKey: KEY_B,
        worktrees: [
          { id: "main", slug: "main", gitWorktreeKey: KEY_A },
          { id: "second", slug: "w-bbbbbbbb", gitWorktreeKey: KEY_B },
        ],
      }),
    ).toEqual({ kind: WorktreeBindingKind.Keyed, worktreeId: "second" });
  });

  test("the first key adopts an unkeyed default row", () => {
    expect(
      resolveWorktreeBinding({
        worktreeKey: KEY_A,
        worktrees: [{ id: "main", slug: "main", gitWorktreeKey: null }],
      }),
    ).toEqual({ kind: WorktreeBindingKind.AdoptDefault });
  });

  test("the first key becomes the default when no row exists yet", () => {
    expect(
      resolveWorktreeBinding({ worktreeKey: KEY_A, worktrees: [] }),
    ).toEqual({ kind: WorktreeBindingKind.AdoptDefault });
  });

  test("a second worktree gets its own row once the default is keyed", () => {
    expect(
      resolveWorktreeBinding({
        worktreeKey: KEY_B,
        worktrees: [{ id: "main", slug: "main", gitWorktreeKey: KEY_A }],
      }),
    ).toEqual({ kind: WorktreeBindingKind.InsertKeyed, slug: "w-bbbbbbbb" });
  });

  test("a slug prefix another key already took is lengthened", () => {
    expect(
      resolveWorktreeBinding({
        worktreeKey: KEY_B_SIBLING,
        worktrees: [
          { id: "main", slug: "main", gitWorktreeKey: KEY_A },
          { id: "second", slug: "w-bbbbbbbb", gitWorktreeKey: KEY_B },
        ],
      }),
    ).toEqual({ kind: WorktreeBindingKind.InsertKeyed, slug: "w-bbbbbbbb1" });
  });
});
