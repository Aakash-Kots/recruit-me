import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AgentProviderKind,
  AgentSessionStatus,
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { reduceWorkbenchTabs } from "@/lib/helpers/workbench/reduce-workbench-tabs";
import type {
  AgentSessionView,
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

const SESSION: AgentSessionView = {
  id: "as_1",
  worktreeId: WORKTREE_ID,
  provider: AgentProviderKind.ClaudeCode,
  providerSessionId: null,
  title: "New session",
  status: AgentSessionStatus.Idle,
  turnCount: 0,
  inputTokens: 0,
  outputTokens: 0,
  reportedCostNanoUsd: 0,
  lastMessageAt: null,
  closedAt: null,
  createdAt: new Date("2026-09-11T00:00:00.000Z"),
  updatedAt: new Date("2026-09-11T00:00:00.000Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toOpenAction(agentSessionId: string): WorkbenchDispatch {
  return {
    kind: WorkbenchDispatchKind.Tabs,
    action: {
      kind: WorkbenchTabsDispatchKind.Opened,
      worktreeId: WORKTREE_ID,
      agentSessionId,
    },
  };
}

function openAll(agentSessionIds: string[]): WorkbenchTabsView {
  return agentSessionIds.reduce(
    (view, agentSessionId) =>
      reduceWorkbenchTabs(view, toOpenAction(agentSessionId)),
    EMPTY_VIEW,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceWorkbenchTabs", () => {
  test("opens a tab and makes it the active one", () => {
    const view = reduceWorkbenchTabs(EMPTY_VIEW, toOpenAction("as_1"));

    expect(view.tabsByWorktreeId[WORKTREE_ID]).toEqual([
      {
        kind: WorkbenchTabKind.AgentSession,
        id: "agent_session:as_1",
        agentSessionId: "as_1",
      },
    ]);
    expect(view.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("agent_session:as_1");
  });

  test("focuses an already open tab rather than adding a second", () => {
    const view = openAll(["as_1", "as_2"]);
    const refocused = reduceWorkbenchTabs(view, toOpenAction("as_1"));

    expect(refocused.tabsByWorktreeId[WORKTREE_ID]).toHaveLength(2);
    expect(refocused.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "agent_session:as_1",
    );
  });

  test("returns the same view when the open tab is already active", () => {
    const view = openAll(["as_1"]);

    expect(reduceWorkbenchTabs(view, toOpenAction("as_1"))).toBe(view);
  });

  test("ignores activating a tab that is not in the strip", () => {
    const view = openAll(["as_1"]);

    expect(
      reduceWorkbenchTabs(view, {
        kind: WorkbenchDispatchKind.Tabs,
        action: {
          kind: WorkbenchTabsDispatchKind.Activated,
          worktreeId: WORKTREE_ID,
          tabId: "agent_session:as_9",
        },
      }),
    ).toBe(view);
  });

  test("activates the right neighbour when the active tab closes", () => {
    const view = reduceWorkbenchTabs(openAll(["as_1", "as_2", "as_3"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Activated,
        worktreeId: WORKTREE_ID,
        tabId: "agent_session:as_2",
      },
    });

    const closed = reduceWorkbenchTabs(view, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "agent_session:as_2",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "agent_session:as_3",
    );
  });

  test("falls back to the left neighbour when the last tab closes", () => {
    const closed = reduceWorkbenchTabs(openAll(["as_1", "as_2"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "agent_session:as_2",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "agent_session:as_1",
    );
  });

  test("leaves the active tab alone when a background tab closes", () => {
    const closed = reduceWorkbenchTabs(openAll(["as_1", "as_2"]), {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Closed,
        worktreeId: WORKTREE_ID,
        tabId: "agent_session:as_1",
      },
    });

    expect(closed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "agent_session:as_2",
    );
  });

  test("rekeys a pending tab in place, keeping its index and its focus", () => {
    const view = openAll(["pending:0", "as_2"]);
    const focused = reduceWorkbenchTabs(view, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Activated,
        worktreeId: WORKTREE_ID,
        tabId: "agent_session:pending:0",
      },
    });

    const rekeyed = reduceWorkbenchTabs(focused, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Rekeyed,
        worktreeId: WORKTREE_ID,
        pendingSessionId: "pending:0",
        agentSessionId: "as_1",
      },
    });

    expect(rekeyed.tabsByWorktreeId[WORKTREE_ID]?.[0]).toEqual({
      kind: WorkbenchTabKind.AgentSession,
      id: "agent_session:as_1",
      agentSessionId: "as_1",
    });
    expect(rekeyed.activeTabIdByWorktreeId[WORKTREE_ID]).toBe(
      "agent_session:as_1",
    );
  });

  test("hydrates the loader's sessions without clobbering an open tab", () => {
    const view = openAll(["as_9"]);
    const hydrated = reduceWorkbenchTabs(view, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.Hydrated,
        sessions: [SESSION],
      },
    });

    expect(
      hydrated.tabsByWorktreeId[WORKTREE_ID]?.map((tab) => tab.id),
    ).toEqual(["agent_session:as_9", "agent_session:as_1"]);
  });

  test("opens a diff tab beside the same file's editor tab", () => {
    const withFile = reduceWorkbenchTabs(EMPTY_VIEW, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.FileOpened,
        worktreeId: WORKTREE_ID,
        path: "src/api.ts",
      },
    });
    const withDiff = reduceWorkbenchTabs(withFile, {
      kind: WorkbenchDispatchKind.Tabs,
      action: {
        kind: WorkbenchTabsDispatchKind.DiffOpened,
        worktreeId: WORKTREE_ID,
        path: "src/api.ts",
      },
    });

    expect(withDiff.tabsByWorktreeId[WORKTREE_ID]).toEqual([
      { kind: WorkbenchTabKind.File, id: "file:src/api.ts", path: "src/api.ts" },
      { kind: WorkbenchTabKind.Diff, id: "diff:src/api.ts", path: "src/api.ts" },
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
    const withSession = reduceWorkbenchTabs(once, toOpenAction("as_1"));
    const again = reduceWorkbenchTabs(withSession, openDiff);

    expect(again.tabsByWorktreeId[WORKTREE_ID]).toHaveLength(2);
    expect(again.activeTabIdByWorktreeId[WORKTREE_ID]).toBe("diff:src/api.ts");
  });

  test("drops the strip of a worktree that no longer exists", () => {
    const view = openAll(["as_1"]);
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
