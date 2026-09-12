import { describe, expect, test } from "vitest";
import {
  DiffFileStatus,
  DiffLoadStatus,
  DiffRefreshReason,
  WorkbenchDiffDispatchKind,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchDiff } from "@/lib/helpers/workbench/reduce-workbench-diff";
import type { DiffFileSummary } from "@/lib/schemas";
import type {
  WorkbenchDiffDispatch,
  WorkbenchDiffView,
  WorkbenchDispatch,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WORKTREE = "wt_a";

const EMPTY_VIEW: WorkbenchDiffView = { byWorktreeId: {}, paths: {} };

const FILE_A: DiffFileSummary = {
  path: "src/a.ts",
  status: DiffFileStatus.Modified,
  oldPath: null,
  additions: 3,
  deletions: 1,
  isBinary: false,
};

const FILE_B: DiffFileSummary = {
  path: "src/b.ts",
  status: DiffFileStatus.Added,
  oldPath: null,
  additions: 10,
  deletions: 0,
  isBinary: false,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function diff(action: WorkbenchDiffDispatch): WorkbenchDispatch {
  return { kind: WorkbenchDispatchKind.Diff, action };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchDiff", () => {
  test("RefreshRequested moves an idle worktree to loading and records the mark", () => {
    const view = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({
        kind: WorkbenchDiffDispatchKind.RefreshRequested,
        worktreeId: WORKTREE,
        reason: DiffRefreshReason.Manual,
        at: 1_000,
      }),
    );
    const state = view.byWorktreeId[WORKTREE];
    expect(state?.status).toBe(DiffLoadStatus.Loading);
    expect(state?.isRefreshPending).toBe(true);
    expect(state?.lastRefresh).toEqual({ reason: DiffRefreshReason.Manual, at: 1_000 });
  });

  test("SummaryLoaded fills files, clears pending, and lands on loaded", () => {
    const view = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({
        kind: WorkbenchDiffDispatchKind.SummaryLoaded,
        worktreeId: WORKTREE,
        baselineSha: "base1",
        files: [FILE_A, FILE_B],
      }),
    );
    const state = view.byWorktreeId[WORKTREE];
    expect(state?.status).toBe(DiffLoadStatus.Loaded);
    expect(state?.baselineSha).toBe("base1");
    expect(state?.files).toEqual([FILE_A, FILE_B]);
    expect(state?.isRefreshPending).toBe(false);
  });

  test("SummaryLoaded keeps a selection whose file still exists", () => {
    const selected = reduceWorkbenchDiff(
      reduceWorkbenchDiff(
        EMPTY_VIEW,
        diff({
          kind: WorkbenchDiffDispatchKind.SummaryLoaded,
          worktreeId: WORKTREE,
          baselineSha: "base1",
          files: [FILE_A, FILE_B],
        }),
      ),
      diff({
        kind: WorkbenchDiffDispatchKind.FileSelected,
        worktreeId: WORKTREE,
        path: FILE_A.path,
      }),
    );
    const reloaded = reduceWorkbenchDiff(
      selected,
      diff({
        kind: WorkbenchDiffDispatchKind.SummaryLoaded,
        worktreeId: WORKTREE,
        baselineSha: "base2",
        files: [FILE_A],
      }),
    );
    expect(reloaded.byWorktreeId[WORKTREE]?.selectedPath).toBe(FILE_A.path);
  });

  test("SummaryLoaded drops a selection whose file vanished and clears the cache", () => {
    const withPair = reduceWorkbenchDiff(
      reduceWorkbenchDiff(
        reduceWorkbenchDiff(
          EMPTY_VIEW,
          diff({
            kind: WorkbenchDiffDispatchKind.SummaryLoaded,
            worktreeId: WORKTREE,
            baselineSha: "base1",
            files: [FILE_A, FILE_B],
          }),
        ),
        diff({
          kind: WorkbenchDiffDispatchKind.FileSelected,
          worktreeId: WORKTREE,
          path: FILE_B.path,
        }),
      ),
      diff({
        kind: WorkbenchDiffDispatchKind.FilePairLoaded,
        worktreeId: WORKTREE,
        path: FILE_B.path,
        baselineContent: "old",
        currentContent: "new",
        isBinary: false,
      }),
    );
    const reloaded = reduceWorkbenchDiff(
      withPair,
      diff({
        kind: WorkbenchDiffDispatchKind.SummaryLoaded,
        worktreeId: WORKTREE,
        baselineSha: "base2",
        files: [FILE_A],
      }),
    );
    const state = reloaded.byWorktreeId[WORKTREE];
    expect(state?.selectedPath).toBeNull();
    expect(state?.fileContentByPath).toEqual({});
  });

  test("SummaryFailed lands on error and clears pending", () => {
    const view = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({ kind: WorkbenchDiffDispatchKind.SummaryFailed, worktreeId: WORKTREE }),
    );
    const state = view.byWorktreeId[WORKTREE];
    expect(state?.status).toBe(DiffLoadStatus.Error);
    expect(state?.isRefreshPending).toBe(false);
  });

  test("FileSelected on the current selection returns the same reference", () => {
    const selected = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({
        kind: WorkbenchDiffDispatchKind.FileSelected,
        worktreeId: WORKTREE,
        path: FILE_A.path,
      }),
    );
    const same = reduceWorkbenchDiff(
      selected,
      diff({
        kind: WorkbenchDiffDispatchKind.FileSelected,
        worktreeId: WORKTREE,
        path: FILE_A.path,
      }),
    );
    expect(same).toBe(selected);
  });

  test("a file pair caches lazily under its path", () => {
    const view = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({
        kind: WorkbenchDiffDispatchKind.FilePairLoaded,
        worktreeId: WORKTREE,
        path: FILE_A.path,
        baselineContent: "old",
        currentContent: "new",
        isBinary: false,
      }),
    );
    expect(view.byWorktreeId[WORKTREE]?.fileContentByPath[FILE_A.path]).toEqual({
      baselineContent: "old",
      currentContent: "new",
      isBinary: false,
      loadStatus: DiffLoadStatus.Loaded,
    });
  });

  test("PathsListed stores the quick-open index off the per-worktree diff", () => {
    const view = reduceWorkbenchDiff(
      EMPTY_VIEW,
      diff({
        kind: WorkbenchDiffDispatchKind.PathsListed,
        worktreeId: WORKTREE,
        paths: ["src/a.ts", "src/b.ts"],
      }),
    );
    expect(view.paths[WORKTREE]).toEqual(["src/a.ts", "src/b.ts"]);
    expect(view.byWorktreeId[WORKTREE]).toBeUndefined();
  });

  test("worktrees are isolated from one another", () => {
    const view = reduceWorkbenchDiff(
      reduceWorkbenchDiff(
        EMPTY_VIEW,
        diff({
          kind: WorkbenchDiffDispatchKind.SummaryLoaded,
          worktreeId: WORKTREE,
          baselineSha: "base1",
          files: [FILE_A],
        }),
      ),
      diff({
        kind: WorkbenchDiffDispatchKind.SummaryLoaded,
        worktreeId: "wt_b",
        baselineSha: "base2",
        files: [FILE_B],
      }),
    );
    expect(view.byWorktreeId[WORKTREE]?.files).toEqual([FILE_A]);
    expect(view.byWorktreeId["wt_b"]?.files).toEqual([FILE_B]);
  });

  test("WorktreeRemoved prunes both the diff and the path index", () => {
    const populated = reduceWorkbenchDiff(
      reduceWorkbenchDiff(
        EMPTY_VIEW,
        diff({
          kind: WorkbenchDiffDispatchKind.SummaryLoaded,
          worktreeId: WORKTREE,
          baselineSha: "base1",
          files: [FILE_A],
        }),
      ),
      diff({
        kind: WorkbenchDiffDispatchKind.PathsListed,
        worktreeId: WORKTREE,
        paths: ["src/a.ts"],
      }),
    );
    const pruned = reduceWorkbenchDiff(populated, {
      kind: WorkbenchDispatchKind.WorktreeRemoved,
      worktreeId: WORKTREE,
    });
    expect(pruned.byWorktreeId[WORKTREE]).toBeUndefined();
    expect(pruned.paths[WORKTREE]).toBeUndefined();
  });

  test("WorktreeRemoved for an absent worktree returns the same reference", () => {
    const same = reduceWorkbenchDiff(EMPTY_VIEW, {
      kind: WorkbenchDispatchKind.WorktreeRemoved,
      worktreeId: "nope",
    });
    expect(same).toBe(EMPTY_VIEW);
  });
});
