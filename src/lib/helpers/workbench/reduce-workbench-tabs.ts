import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchTabKind,
  WorkbenchTabsDispatchKind,
} from "@/lib/enums/workbench";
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

// Opening a tab that is already there focuses it rather than adding a second.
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

    // A file tab is keyed by its path within the worktree; opening one already
    // open focuses it.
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

        // Fs frames reshape buffers and the diff, never the tab strip, which
        // only tracks a tab's existence.
        case WorkbenchChannel.Terminal:
        case WorkbenchChannel.Fs:
          return view;
      }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.EditorBuffers:
    case WorkbenchDispatchKind.Diff:
      return view;
  }
}
