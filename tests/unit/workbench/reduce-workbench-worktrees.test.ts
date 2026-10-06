import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchWorktrees } from "@/lib/helpers/workbench/reduce-workbench-worktrees";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type {
  WorkbenchDispatch,
  WorkbenchWorktreesView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAIN_WORKTREE: WorkbenchWorktree = {
  id: "wt_main",
  name: "Main",
  slug: "main",
  branchName: "workbench/main",
  path: "/home/user/repo",
  isDefault: true,
  createdFromSha: null,
};

const SPIKE_WORKTREE: WorkbenchWorktree = {
  ...MAIN_WORKTREE,
  id: "wt_spike",
  name: "Spike",
  slug: "spike",
  branchName: "workbench/spike",
  path: "/home/user/worktrees/spike",
  isDefault: false,
};

const EMPTY_VIEW: WorkbenchWorktreesView = {
  worktrees: [],
  activeWorktreeId: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toStatusAction(
  worktrees: readonly WorkbenchWorktree[],
): WorkbenchDispatch {
  return {
    kind: WorkbenchDispatchKind.ServerFrame,
    frame: {
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq: 1,
      kind: ControlServerFrameKind.Status,
      payload: {
        stage: WorkbenchBootstrapStage.Ready,
        worktrees: [...worktrees],
      },
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchWorktrees", () => {
  test("the first status frame takes the list and selects the default worktree", () => {
    const next = reduceWorkbenchWorktrees(
      EMPTY_VIEW,
      toStatusAction([SPIKE_WORKTREE, MAIN_WORKTREE]),
    );

    expect(next.worktrees).toEqual([SPIKE_WORKTREE, MAIN_WORKTREE]);
    expect(next.activeWorktreeId).toBe("wt_main");
  });

  test("a later status frame keeps a selection that still exists", () => {
    const next = reduceWorkbenchWorktrees(
      {
        worktrees: [MAIN_WORKTREE, SPIKE_WORKTREE],
        activeWorktreeId: "wt_spike",
      },
      toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
    );

    expect(next.activeWorktreeId).toBe("wt_spike");
  });

  test("falls back to the default when the selection is gone", () => {
    const next = reduceWorkbenchWorktrees(
      {
        worktrees: [MAIN_WORKTREE, SPIKE_WORKTREE],
        activeWorktreeId: "wt_spike",
      },
      toStatusAction([MAIN_WORKTREE]),
    );

    expect(next.activeWorktreeId).toBe("wt_main");
  });

  test("falls back to the first worktree when none is the default", () => {
    const next = reduceWorkbenchWorktrees(
      EMPTY_VIEW,
      toStatusAction([SPIKE_WORKTREE]),
    );

    expect(next.activeWorktreeId).toBe("wt_spike");
  });

  test("an empty list selects nothing", () => {
    const next = reduceWorkbenchWorktrees(
      { worktrees: [MAIN_WORKTREE], activeWorktreeId: "wt_main" },
      toStatusAction([]),
    );

    expect(next).toEqual(EMPTY_VIEW);
  });

  test("any other action returns the same view", () => {
    const view: WorkbenchWorktreesView = {
      worktrees: [MAIN_WORKTREE],
      activeWorktreeId: "wt_main",
    };

    expect(
      reduceWorkbenchWorktrees(view, {
        kind: WorkbenchDispatchKind.SocketOpened,
      }),
    ).toBe(view);
  });
});
