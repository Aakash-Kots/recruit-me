import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  TerminalServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorktreeLifecycle,
  WorktreeStatus,
} from "@/lib/enums/workbench";
import { reduceWorkbenchWorktrees } from "@/lib/helpers/workbench/reduce-workbench-worktrees";
import type { WorkbenchWorktree, WorktreeGitStatus } from "@/lib/schemas";
import type {
  WorkbenchDispatch,
  WorkbenchWorktreesView,
  WorktreeView,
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function ready(
  worktree: WorkbenchWorktree,
  overrides: Partial<WorktreeView> = {},
): WorktreeView {
  return {
    ...worktree,
    status: WorktreeStatus.Active,
    lifecycle: WorktreeLifecycle.Ready,
    git: null,
    ...overrides,
  };
}

function viewOf(
  worktrees: readonly WorktreeView[],
  activeWorktreeId: string | null,
  nextPendingWorktreeIndex = 0,
): WorkbenchWorktreesView {
  return {
    worktrees,
    activeWorktreeId,
    nextPendingWorktreeIndex,
    safetyByWorktreeId: {},
  };
}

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
  test("the first status frame selects the default worktree", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf([], null),
      toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
    );
    expect(next.activeWorktreeId).toBe("wt_main");
    expect(next.worktrees.map((worktree) => worktree.lifecycle)).toEqual([
      WorktreeLifecycle.Ready,
      WorktreeLifecycle.Ready,
    ]);
  });

  // A reconnect resends the whole list, and it must not throw the candidate
  // back to the default worktree they had navigated away from.
  test("a status frame keeps a selection that still exists", () => {
    expect(
      reduceWorkbenchWorktrees(
        viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_spike"),
        toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
      ).activeWorktreeId,
    ).toBe("wt_spike");
  });

  test("a status frame that drops the selected worktree falls back to the default", () => {
    expect(
      reduceWorkbenchWorktrees(
        viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_spike"),
        toStatusAction([MAIN_WORKTREE]),
      ).activeWorktreeId,
    ).toBe("wt_main");
  });

  // The daemon's list never carries lifecycle or git, so a frame that confirms a
  // worktree still exists must not flatten the richer state the client holds.
  test("a status frame preserves client-only lifecycle and git of listed worktrees", () => {
    const git: WorktreeGitStatus = {
      worktreeId: "wt_spike",
      ahead: 2,
      behind: 0,
      isDirty: true,
      dirtyFileCount: 3,
      unpushedCommitCount: 2,
      upstreamBranch: null,
    };
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE, { git })],
        "wt_main",
      ),
      toStatusAction([MAIN_WORKTREE, SPIKE_WORKTREE]),
    );
    expect(next.worktrees.find((w) => w.id === "wt_spike")?.git).toEqual(git);
  });

  test("a status frame keeps an in-flight worktree it has not listed yet", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [
          ready(MAIN_WORKTREE),
          ready(SPIKE_WORKTREE, { lifecycle: WorktreeLifecycle.Materializing }),
        ],
        "wt_main",
      ),
      toStatusAction([MAIN_WORKTREE]),
    );
    expect(next.worktrees.map((w) => w.id)).toContain("wt_spike");
  });

  test("a status frame drops a ready worktree it no longer lists", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_main"),
      toStatusAction([MAIN_WORKTREE]),
    );
    expect(next.worktrees.map((w) => w.id)).not.toContain("wt_spike");
  });

  test("a create request appends a pending worktree and bumps the counter", () => {
    const next = reduceWorkbenchWorktrees(viewOf([ready(MAIN_WORKTREE)], "wt_main"), {
      kind: WorkbenchDispatchKind.WorktreeCreateRequested,
      name: "Spike It",
    });
    expect(next.nextPendingWorktreeIndex).toBe(1);
    const pending = next.worktrees.at(-1);
    expect(pending?.id).toBe("pending:0");
    expect(pending?.lifecycle).toBe(WorktreeLifecycle.Pending);
    expect(pending?.slug).toBe("spike-it");
  });

  test("a create success rekeys the pending worktree in place", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [
          ready(MAIN_WORKTREE),
          ready(SPIKE_WORKTREE, {
            id: "pending:0",
            lifecycle: WorktreeLifecycle.Pending,
          }),
        ],
        "pending:0",
      ),
      {
        kind: WorkbenchDispatchKind.WorktreeCreateSucceeded,
        pendingId: "pending:0",
        worktree: SPIKE_WORKTREE,
      },
    );
    expect(next.worktrees[1]?.id).toBe("wt_spike");
    expect(next.worktrees[1]?.lifecycle).toBe(WorktreeLifecycle.Materializing);
    expect(next.activeWorktreeId).toBe("wt_spike");
  });

  test("a create failure drops the pending worktree", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [
          ready(MAIN_WORKTREE),
          ready(SPIKE_WORKTREE, {
            id: "pending:0",
            lifecycle: WorktreeLifecycle.Pending,
          }),
        ],
        "wt_main",
      ),
      { kind: WorkbenchDispatchKind.WorktreeCreateFailed, pendingId: "pending:0" },
    );
    expect(next.worktrees.map((w) => w.id)).toEqual(["wt_main"]);
  });

  test("a materialized frame marks the worktree ready and stamps its base sha", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [
          ready(MAIN_WORKTREE),
          ready(SPIKE_WORKTREE, { lifecycle: WorktreeLifecycle.Materializing }),
        ],
        "wt_main",
      ),
      {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 2,
          kind: ControlServerFrameKind.WorktreeMaterialized,
          payload: { worktreeId: "wt_spike", headSha: "abc123" },
        },
      },
    );
    const spike = next.worktrees.find((w) => w.id === "wt_spike");
    expect(spike?.lifecycle).toBe(WorktreeLifecycle.Ready);
    expect(spike?.createdFromSha).toBe("abc123");
  });

  test("a materialize-failed frame marks the worktree failed", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf(
        [
          ready(MAIN_WORKTREE),
          ready(SPIKE_WORKTREE, { lifecycle: WorktreeLifecycle.Materializing }),
        ],
        "wt_main",
      ),
      {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 3,
          kind: ControlServerFrameKind.WorktreeMaterializeFailed,
          payload: { worktreeId: "wt_spike", reason: "git failed" },
        },
      },
    );
    expect(next.worktrees.find((w) => w.id === "wt_spike")?.lifecycle).toBe(
      WorktreeLifecycle.Failed,
    );
  });

  test("a git-status frame merges each status onto its worktree by id", () => {
    const git: WorktreeGitStatus = {
      worktreeId: "wt_spike",
      ahead: 1,
      behind: 0,
      isDirty: false,
      dirtyFileCount: 0,
      unpushedCommitCount: 1,
      upstreamBranch: "origin/workbench/spike",
    };
    const next = reduceWorkbenchWorktrees(
      viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_main"),
      {
        kind: WorkbenchDispatchKind.ServerFrame,
        frame: {
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Control,
          seq: 4,
          kind: ControlServerFrameKind.WorktreeGitStatus,
          payload: { statuses: [git] },
        },
      },
    );
    expect(next.worktrees.find((w) => w.id === "wt_spike")?.git).toEqual(git);
    expect(next.worktrees.find((w) => w.id === "wt_main")?.git).toBeNull();
  });

  test("removing the active worktree reassigns the selection to a neighbor", () => {
    const next = reduceWorkbenchWorktrees(
      viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_spike"),
      { kind: WorkbenchDispatchKind.WorktreeRemoved, worktreeId: "wt_spike" },
    );
    expect(next.worktrees.map((w) => w.id)).toEqual(["wt_main"]);
    expect(next.activeWorktreeId).toBe("wt_main");
  });

  test("activating a ready worktree selects it", () => {
    expect(
      reduceWorkbenchWorktrees(
        viewOf([ready(MAIN_WORKTREE), ready(SPIKE_WORKTREE)], "wt_main"),
        { kind: WorkbenchDispatchKind.WorktreeActivated, worktreeId: "wt_spike" },
      ).activeWorktreeId,
    ).toBe("wt_spike");
  });

  test("activating a worktree that is not ready is ignored", () => {
    expect(
      reduceWorkbenchWorktrees(
        viewOf(
          [
            ready(MAIN_WORKTREE),
            ready(SPIKE_WORKTREE, { lifecycle: WorktreeLifecycle.Materializing }),
          ],
          "wt_main",
        ),
        { kind: WorkbenchDispatchKind.WorktreeActivated, worktreeId: "wt_spike" },
      ).activeWorktreeId,
    ).toBe("wt_main");
  });

  test("activating a worktree the client does not know is ignored", () => {
    expect(
      reduceWorkbenchWorktrees(viewOf([ready(MAIN_WORKTREE)], "wt_main"), {
        kind: WorkbenchDispatchKind.WorktreeActivated,
        worktreeId: "wt_ghost",
      }).activeWorktreeId,
    ).toBe("wt_main");
  });

  test("a terminal frame leaves the worktrees untouched", () => {
    const view = viewOf([ready(MAIN_WORKTREE)], "wt_main");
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
