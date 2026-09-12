import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type {
  WorkbenchDispatch,
  WorkbenchWorktreesView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The selection survives a `status` frame whenever the worktree it names still
// exists, so a reconnect does not throw the candidate back to the default.
/** Fold one transition into the worktree half of the workbench store. */
export function reduceWorkbenchWorktrees(
  view: WorkbenchWorktreesView,
  action: WorkbenchDispatch,
): WorkbenchWorktreesView {
  switch (action.kind) {
    case WorkbenchDispatchKind.WorktreeActivated:
      return view.worktrees.some((worktree) => worktree.id === action.worktreeId)
        ? { ...view, activeWorktreeId: action.worktreeId }
        : view;

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.Tabs:
      return view;

    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        case WorkbenchChannel.Control:
          switch (action.frame.kind) {
            case ControlServerFrameKind.Status: {
              const { worktrees } = action.frame.payload;
              const isSelectionLive = worktrees.some(
                (worktree) => worktree.id === view.activeWorktreeId,
              );
              const defaultWorktree = worktrees.find(
                (worktree) => worktree.isDefault,
              );

              return {
                worktrees,
                activeWorktreeId: isSelectionLive
                  ? view.activeWorktreeId
                  : (defaultWorktree?.id ?? null),
              };
            }

            case ControlServerFrameKind.BootstrapProgress:
            case ControlServerFrameKind.ReplayGap:
            case ControlServerFrameKind.Error:
              return view;
          }

        case WorkbenchChannel.Terminal:
        case WorkbenchChannel.Agent:
          return view;
      }
  }
}
