import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchTabs } from "@/lib/helpers/workbench/reduce-workbench-tabs";
import type {
  WorkbenchDispatch,
  WorkbenchTabsView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WORKTREE_ID = "wt_main";

const EMPTY_VIEW: WorkbenchTabsView = {
  tabsByWorktreeId: {},
  activeTabIdByWorktreeId: {},
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toOpenFileAction(path: string): WorkbenchDispatch {
  return {
    kind: WorkbenchDispatchKind.Tabs,
    action: {
      kind: WorkbenchTabsDispatchKind.FileOpened,
      worktreeId: WORKTREE_ID,
      path,
    },
  };
}

function openAll(paths: string[]): WorkbenchTabsView {
  return paths.reduce(
    (view, path) => reduceWorkbenchTabs(view, toOpenFileAction(path)),
    EMPTY_VIEW,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchTabs", () => {
  test("opens a file tab and makes it the active one", () => {
    const view = reduceWorkbenchTabs(EMPTY_VIEW, toOpenFileAction("a.ts"));

    expect(view.tabsByWorktreeId[WORKTREE_ID]).toEqual([
      { kind: WorkbenchTabKind.File, id: "file:a.ts", path: "a.ts" },
    ]);
    expect(view.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("file:a.ts");
  });

  test("focuses an already open tab rather than adding a second", () => {
    const view = openAll(["a.ts", "b.ts"]);
    const refocused = reduceWorkbenchTabs(view, toOpenFileAction("a.ts"));

    expect(refocused.tabsByWorktreeId[WORKTREE_ID]).toHaveLength(2);
    expect(refocused.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("file:a.ts");
  });

  test("returns the same view when the open tab is already active", () => {
    const view = openAll(["a.ts"]);

    expect(reduceWorkbenchTabs(view, toOpenFileAction("a.ts"))).toBe(view);
  });

  test("ignores activating a tab that is not in the strip", () => {
    const view = openAll(["a.ts"]);

    expect(
      reduceWorkbenchTabs(view, {
        kind: WorkbenchDispatchKind.Tabs,
        action: {
          kind: WorkbenchTabsDispatchKind.Activated,
          worktreeId: WORKTREE_ID,
          tabId: "file:z.ts",
        },
      }),
    ).toBe(view);
  });

  test("activates the right neighbour when the active tab closes", () => {
    const view = reduceWorkbenchTabs(openAll(["a.ts", "b.ts", "c.ts"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Activated,
        worktreeId: WORKTREE_ID,
        tabId: "file:b.ts",
      },
    });

    const closed = reduceWorkbenchTabs(view, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "file:b.ts",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("file:c.ts");
  });

  test("falls back to the left neighbour when the last tab closes", () => {
    const closed = reduceWorkbenchTabs(openAll(["a.ts", "b.ts"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "file:b.ts",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("file:a.ts");
  });

  test("leaves the active tab alone when a background tab closes", () => {
    const closed = reduceWorkbenchTabs(openAll(["a.ts", "b.ts"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "file:a.ts",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("file:b.ts");
  });

  test("opens a diff tab beside the same file's editor tab", () => {
    const withFile = reduceWorkbenchTabs(
      EMPTY_VIEW,
      toOpenFileAction("src/api.ts"),
    );
    const withDiff = reduceWorkbenchTabs(withFile, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.DiffOpened,
        worktreeId: WORKTREE_ID,
        path: "src/api.ts",
      },
    });

    expect(withDiff.tabsByWorktreeId[WORKTREE_ID]).toEqual([
      {
        kind: WorkbenchTabKind.File,
        id: "file:src/api.ts",
        path: "src/api.ts",
      },
      {
        kind: WorkbenchTabKind.Diff,
        id: "diff:src/api.ts",
        path: "src/api.ts",
      },
    ]);
    expect(withDiff.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "diff:src/api.ts",
    );
  });

  test("focuses an already-open diff tab instead of adding another", () => {
    const openDiff: WorkbenchDispatch = {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.DiffOpened,
        worktreeId: WORKTREE_ID,
        path: "src/api.ts",
      },
    };
    const once = reduceWorkbenchTabs(EMPTY_VIEW, openDiff);
    const withFile = reduceWorkbenchTabs(once, toOpenFileAction("b.ts"));
    const again = reduceWorkbenchTabs(withFile, openDiff);

    expect(again.tabsByWorktreeId[WORKTREE_ID]).toHaveLength(2);
    expect(again.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("diff:src/api.ts");
  });

  test("drops the strip of a worktree that no longer exists", () => {
    const view = openAll(["a.ts"]);
    const pruned = reduceWorkbenchTabs(view, {
      kind: WorkbenchDispatchKind.ServerFrame,
      frame: {
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq: 1,
        kind: ControlServerFrameKind.Status,
        payload: {
          stage: WorkbenchBootstrapStage.Ready,
          worktrees: [],
        },
      },
    });

    expect(pruned.tabsByWorktreeId).toEqual({});
    expect(pruned.activeTabIdByWorktreeId).toEqual({});
  });
});
