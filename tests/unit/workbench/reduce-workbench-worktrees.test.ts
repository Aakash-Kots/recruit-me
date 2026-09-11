import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  TerminalServerFrameKind,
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
      payload: { stage: WorkbenchBootstrapStage.Ready, worktrees: [...worktrees] },
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchWorktrees", () => {
  test("the first status frame selects the default worktree", () => {
    expect(
      reduceWorkbenchWorktrees(
        EMPTY_VIEW,
        toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
      ).activeWorktreeId,
    ).toBe("wt_main");
  });

  // A reconnect resends the whole list, and it must not throw the candidate
  // back to the default worktree they had navigated away from.
  test("a status frame keeps a selection that still exists", () => {
    expect(
      reduceWorkbenchWorktrees(
        { worktrees: [MAIN_WORKTREE, SPIKE_WORKTREE], activeWorktreeId: "wt_spike" },
        toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
      ).activeWorktreeId,
    ).toBe("wt_spike");
  });

  test("a status frame that drops the selected worktree falls back to the default", () => {
    expect(
      reduceWorkbenchWorktrees(
        { worktrees: [MAIN_WORKTREE, SPIKE_WORKTREE], activeWorktreeId: "wt_spike" },
        toStatusAction([MAIN_WORKTREE]),
      ).activeWorktreeId,
    ).toBe("wt_main");
  });

  test("activating a known worktree selects it", () => {
    expect(
      reduceWorkbenchWorktrees(
        { worktrees: [MAIN_WORKTREE, SPIKE_WORKTREE], activeWorktreeId: "wt_main" },
        {
          kind: WorkbenchDispatchKind.WorktreeActivated,
          worktreeId: "wt_spike",
        },
      ).activeWorktreeId,
    ).toBe("wt_spike");
  });

  test("activating a worktree the client does not know is ignored", () => {
    expect(
      reduceWorkbenchWorktrees(
        { worktrees: [MAIN_WORKTREE], activeWorktreeId: "wt_main" },
        {
          kind: WorkbenchDispatchKind.WorktreeActivated,
          worktreeId: "wt_ghost",
        },
      ).activeWorktreeId,
    ).toBe("wt_main");
  });

  test("a terminal frame leaves the worktrees untouched", () => {
    const view: WorkbenchWorktreesView = {
      worktrees: [MAIN_WORKTREE],
      activeWorktreeId: "wt_main",
    };

    expect(
      reduceWorkbenchWorktrees(view, {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: "wt_main",
          seq: 0,
          kind: TerminalServerFrameKind.Output,
          payload: { data: "hello" },
        },
      }),
    ).toBe(view);
  });
});
