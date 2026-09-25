import { HARNESS_WORKTREE_SLUG_PREFIX } from "@/lib/constants/harness";
import { WORKBENCH_DEFAULT_WORKTREE_SLUG } from "@/lib/constants/workbench";
import { WorktreeBindingKind } from "@/lib/enums/harness";
import type {
  WorktreeBinding,
  WorktreeBindingCandidate,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveWorktreeBindingInput = {
  worktreeKey: string;
  worktrees: WorktreeBindingCandidate[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KEYED_SLUG_MIN_KEY_CHARS = 8;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The first real worktree takes the default row rather than a new one, so the
// synthetic row an earlier hook made never sits empty beside it.
/** Decide which assessment worktree row a git worktree key binds to. */
export function resolveWorktreeBinding({
  worktreeKey,
  worktrees,
}: ResolveWorktreeBindingInput): WorktreeBinding {
  const keyed = worktrees.find((row) => row.gitWorktreeKey === worktreeKey);
  if (keyed) return { kind: WorktreeBindingKind.Keyed, worktreeId: keyed.id };

  const defaultRow = worktrees.find(
    (row) => row.slug === WORKBENCH_DEFAULT_WORKTREE_SLUG,
  );
  if (!defaultRow || defaultRow.gitWorktreeKey === null) {
    return { kind: WorktreeBindingKind.AdoptDefault };
  }

  // A shared eight-character prefix is vanishingly rare, but the slug index
  // would reject it, so the prefix grows until it is free.
  const takenSlugs = new Set(worktrees.map((row) => row.slug));
  const slug =
    Array.from(
      { length: worktreeKey.length - KEYED_SLUG_MIN_KEY_CHARS + 1 },
      (_, index) =>
        `${HARNESS_WORKTREE_SLUG_PREFIX}${worktreeKey.slice(0, KEYED_SLUG_MIN_KEY_CHARS + index)}`,
    ).find((candidate) => !takenSlugs.has(candidate)) ??
    `${HARNESS_WORKTREE_SLUG_PREFIX}${worktreeKey}`;
  return { kind: WorktreeBindingKind.InsertKeyed, slug };
}
