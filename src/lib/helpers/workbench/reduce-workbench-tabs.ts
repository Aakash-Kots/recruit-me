import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
import { toAgentSessionTabId } from "@/lib/helpers/workbench/to-agent-session-tab-id";
import type {
  WorkbenchDispatch,
  WorkbenchTab,
  WorkbenchTabsView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenTabInput = {
  view: WorkbenchTabsView;
  worktreeId: string;
  tab: WorkbenchTab;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function withWorktreeTabs(
  view: WorkbenchTabsView,
  worktreeId: string,
  tabs: readonly WorkbenchTab[],
  activeTabId: string | null,
): WorkbenchTabsView {
  return {
    tabsByWorktreeId: { ...view.tabsByWorktreeId, [worktreeId]: tabs },
    activeTabIdByWorktreeId: {
      ...view.activeTabIdByWorktreeId,
      [worktreeId]: activeTabId,
    },
  };
}

// Opening a tab that is already there focuses it rather than adding a second:
// two tabs onto one session would race each other for the driver seat.
function openTab({ view, worktreeId, tab }: OpenTabInput): WorkbenchTabsView {
  const tabs = view.tabsByWorktreeId[worktreeId] ?? [];
  const existing = tabs.find((candidate) => candidate.id === tab.id);

  if (existing !== undefined) {
    return view.activeTabIdByWorktreeId[worktreeId] === tab.id
      ? view
      : withWorktreeTabs(view, worktreeId, tabs, tab.id);
  }

  return withWorktreeTabs(view, worktreeId, [...tabs, tab], tab.id);
}

// The right neighbour, the way every editor closes a tab; the left one only
// when the tab that just went was the last in the strip.
function toNeighbourTabId(
  tabs: readonly WorkbenchTab[],
  closedIndex: number,
): string | null {
  const remaining = tabs.filter((_, index) => index !== closedIndex);
  const neighbour = remaining[closedIndex] ?? remaining[closedIndex - 1];

  return neighbour?.id ?? null;
}

function reduceTabsAction(
  view: WorkbenchTabsView,
  action: Extract<
    WorkbenchDispatch,
    { kind: WorkbenchDispatchKind.Tabs }
  >["action"],
): WorkbenchTabsView {
  switch (action.kind) {
    case WorkbenchTabsDispatchKind.Opened:
      return openTab({
        view,
        worktreeId: action.worktreeId,
        tab: {
          kind: WorkbenchTabKind.AgentSession,
          id: toAgentSessionTabId(action.agentSessionId),
          agentSessionId: action.agentSessionId,
        },
      });

    case WorkbenchTabsDispatchKind.Activated: {
      const tabs = view.tabsByWorktreeId[action.worktreeId] ?? [];
      if (!tabs.some((tab) => tab.id === action.tabId)) return view;
      if (view.activeTabIdByWorktreeId[action.worktreeId] === action.tabId) {
        return view;
      }

      return withWorktreeTabs(view, action.worktreeId, tabs, action.tabId);
    }

    case WorkbenchTabsDispatchKind.Closed: {
      const tabs = view.tabsByWorktreeId[action.worktreeId] ?? [];
      const closedIndex = tabs.findIndex((tab) => tab.id === action.tabId);
      if (closedIndex === -1) return view;

      const remaining = tabs.filter((_, index) => index !== closedIndex);
      const activeTabId = view.activeTabIdByWorktreeId[action.worktreeId];

      return withWorktreeTabs(
        view,
        action.worktreeId,
        remaining,
        activeTabId === action.tabId
          ? toNeighbourTabId(tabs, closedIndex)
          : (activeTabId ?? null),
      );
    }

    // In place at the same index: the tab the candidate is typing into must not
    // move, or jump to the end, the moment the create answer lands.
    case WorkbenchTabsDispatchKind.Rekeyed: {
      const tabs = view.tabsByWorktreeId[action.worktreeId] ?? [];
      const pendingTabId = toAgentSessionTabId(action.pendingSessionId);
      const pendingIndex = tabs.findIndex((tab) => tab.id === pendingTabId);
      if (pendingIndex === -1) return view;

      const tabId = toAgentSessionTabId(action.agentSessionId);

      return withWorktreeTabs(
        view,
        action.worktreeId,
        tabs.map((tab, index) =>
          index === pendingIndex
            ? {
                kind: WorkbenchTabKind.AgentSession,
                id: tabId,
                agentSessionId: action.agentSessionId,
              }
            : tab,
        ),
        view.activeTabIdByWorktreeId[action.worktreeId] === pendingTabId
          ? tabId
          : (view.activeTabIdByWorktreeId[action.worktreeId] ?? null),
      );
    }

    // A file tab is keyed by its path within the worktree; opening one already
    // open focuses it, the same way an agent session tab does.
    case WorkbenchTabsDispatchKind.FileOpened:
      return openTab({
        view,
        worktreeId: action.worktreeId,
        tab: {
          kind: WorkbenchTabKind.File,
          id: `file:${action.path}`,
          path: action.path,
        },
      });

    // Beside the file's own tab rather than in place of it: the same path can be
    // open for editing and for review at once.
    case WorkbenchTabsDispatchKind.DiffOpened:
      return openTab({
        view,
        worktreeId: action.worktreeId,
        tab: {
          kind: WorkbenchTabKind.Diff,
          id: `diff:${action.path}`,
          path: action.path,
        },
      });

    // Only ever additive: the loader's list is a snapshot from before the socket
    // opened, so a tab already on screen is the newer of the two.
    case WorkbenchTabsDispatchKind.Hydrated:
      return action.sessions.reduce(
        (hydrated, session) =>
          openTab({
            view: hydrated,
            worktreeId: session.worktreeId,
            tab: {
              kind: WorkbenchTabKind.AgentSession,
              id: toAgentSessionTabId(session.id),
              agentSessionId: session.id,
            },
          }),
        view,
      );
  }
}

// Keyed by worktree rather than flat: each worktree is its own workspace, and
// switching between them has to find the strip exactly as it was left.
/** Fold one transition into the tab strips of every worktree. */
export function reduceWorkbenchTabs(
  view: WorkbenchTabsView,
  action: WorkbenchDispatch,
): WorkbenchTabsView {
  switch (action.kind) {
    case WorkbenchDispatchKind.Tabs:
      return reduceTabsAction(view, action.action);

    // A deleted worktree takes its strip with it at once, rather than waiting for
    // the daemon's next status frame to prune it as stale.
    case WorkbenchDispatchKind.WorktreeRemoved: {
      if (!(action.worktreeId in view.tabsByWorktreeId)) return view;
      return {
        tabsByWorktreeId: Object.fromEntries(
          Object.entries(view.tabsByWorktreeId).filter(
            ([worktreeId]) => worktreeId !== action.worktreeId,
          ),
        ),
        activeTabIdByWorktreeId: Object.fromEntries(
          Object.entries(view.activeTabIdByWorktreeId).filter(
            ([worktreeId]) => worktreeId !== action.worktreeId,
          ),
        ),
      };
    }

    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        // A worktree that is gone takes its strip with it; leaving the entries
        // behind would resurrect them if the same id ever came back.
        case WorkbenchChannel.Control: {
          if (action.frame.kind !== ControlServerFrameKind.Status) return view;

          const liveIds = new Set(
            action.frame.payload.worktrees.map((worktree) => worktree.id),
          );
          const staleIds = Object.keys(view.tabsByWorktreeId).filter(
            (worktreeId) => !liveIds.has(worktreeId),
          );
          if (staleIds.length === 0) return view;

          return {
            tabsByWorktreeId: Object.fromEntries(
              Object.entries(view.tabsByWorktreeId).filter(
                ([worktreeId]) => !staleIds.includes(worktreeId),
              ),
            ),
            activeTabIdByWorktreeId: Object.fromEntries(
              Object.entries(view.activeTabIdByWorktreeId).filter(
                ([worktreeId]) => !staleIds.includes(worktreeId),
              ),
            ),
          };
        }

        // Agent frames reshape sessions, fs frames reshape buffers and the diff;
        // neither touches the tab strip, which only tracks a tab's existence.
        case WorkbenchChannel.Terminal:
        case WorkbenchChannel.Agent:
        case WorkbenchChannel.Fs:
          return view;
      }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.WorktreeActivated:
    case WorkbenchDispatchKind.WorktreeCreateRequested:
    case WorkbenchDispatchKind.WorktreeCreateSucceeded:
    case WorkbenchDispatchKind.WorktreeCreateFailed:
    case WorkbenchDispatchKind.WorktreeRenamed:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.EditorBuffers:
    case WorkbenchDispatchKind.Diff:
      return view;
  }
}
