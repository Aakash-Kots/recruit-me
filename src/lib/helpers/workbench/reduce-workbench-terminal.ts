import {
  ControlServerFrameKind,
  TerminalServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorkbenchPtyStatus,
} from "@/lib/enums/workbench";
import type {
  WorkbenchDispatch,
  WorkbenchPtyView,
  WorkbenchTerminalView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToUpdatedViewInput = {
  view: WorkbenchTerminalView;
  pty: WorkbenchPtyView;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toUpdatedView({
  view,
  pty,
}: ToUpdatedViewInput): WorkbenchTerminalView {
  return { ptys: { ...view.ptys, [pty.worktreeId]: pty } };
}

// The bytes never reach the store: xterm's own buffer is the durable copy, it is
// ring-limited already, and a large `cat` would otherwise accumulate megabytes
// of immutable state that nothing ever reads.
/** Fold one transition into the terminal half of the workbench store. */
export function reduceWorkbenchTerminal(
  view: WorkbenchTerminalView,
  action: WorkbenchDispatch,
): WorkbenchTerminalView {
  switch (action.kind) {
    // Also the respawn path: a re-open is a fresh shell, so the fields the last
    // one died with are cleared while its replay generation is kept.
    case WorkbenchDispatchKind.TerminalOpenSent: {
      const existing = view.ptys[action.worktreeId];

      return toUpdatedView({
        view,
        pty: {
          worktreeId: action.worktreeId,
          status: WorkbenchPtyStatus.Open,
          exitCode: null,
          signal: null,
          closedReason: null,
          hasUnseenOutput: false,
          replayGeneration: existing?.replayGeneration ?? 0,
        },
      });
    }

    // Restarting is returning the shell to idle rather than a second open path:
    // the effect that opens a PTY already fires on exactly that transition.
    case WorkbenchDispatchKind.TerminalRestartRequested: {
      const pty = view.ptys[action.worktreeId];
      if (pty === undefined) return view;

      return toUpdatedView({
        view,
        pty: {
          ...pty,
          status: WorkbenchPtyStatus.Idle,
          exitCode: null,
          signal: null,
          closedReason: null,
        },
      });
    }

    case WorkbenchDispatchKind.TerminalViewed: {
      const pty = view.ptys[action.worktreeId];
      if (pty === undefined || !pty.hasUnseenOutput) return view;

      return toUpdatedView({ view, pty: { ...pty, hasUnseenOutput: false } });
    }

    // Every open PTY goes back to idle, which is what makes the reconnect path
    // the same effect as the first open rather than a second one beside it.
    case WorkbenchDispatchKind.SocketClosed: {
      const entries = Object.values(view.ptys);
      if (!entries.some((pty) => pty.status === WorkbenchPtyStatus.Open)) {
        return view;
      }

      return {
        ptys: Object.fromEntries(
          entries.map((pty) => [
            pty.worktreeId,
            pty.status === WorkbenchPtyStatus.Open
              ? { ...pty, status: WorkbenchPtyStatus.Idle }
              : pty,
          ]),
        ),
      };
    }

    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        case WorkbenchChannel.Terminal: {
          const pty = view.ptys[action.frame.channelId];
          if (pty === undefined) return view;

          switch (action.frame.kind) {
            case TerminalServerFrameKind.Output:
              // One bit, not the bytes: after the first frame there is nothing
              // left to record, so a flood allocates no state at all.
              return pty.hasUnseenOutput
                ? view
                : toUpdatedView({
                    view,
                    pty: { ...pty, hasUnseenOutput: true },
                  });

            // Rendered imperatively into xterm by the drawer, so there is
            // nothing about it worth keeping.
            case TerminalServerFrameKind.Truncated:
              return view;

            case TerminalServerFrameKind.Exit:
              return toUpdatedView({
                view,
                pty: {
                  ...pty,
                  status: WorkbenchPtyStatus.Exited,
                  exitCode: action.frame.payload.exitCode,
                  signal: action.frame.payload.signal,
                  hasUnseenOutput: true,
                },
              });

            case TerminalServerFrameKind.Closed:
              return toUpdatedView({
                view,
                pty: {
                  ...pty,
                  status: WorkbenchPtyStatus.Closed,
                  closedReason: action.frame.payload.reason,
                },
              });
          }
        }

        case WorkbenchChannel.Control:
          switch (action.frame.kind) {
            // The PTY is alive and still streaming; only the browser's copy of
            // the scrollback is untrustworthy, so the status is left alone.
            case ControlServerFrameKind.ReplayGap: {
              const { channel, channelId } = action.frame.payload;
              if (channel !== WorkbenchChannel.Terminal || channelId === null) {
                return view;
              }

              const pty = view.ptys[channelId];
              if (pty === undefined) return view;

              return toUpdatedView({
                view,
                pty: { ...pty, replayGeneration: pty.replayGeneration + 1 },
              });
            }

            case ControlServerFrameKind.BootstrapProgress:
            case ControlServerFrameKind.Status:
            case ControlServerFrameKind.Error:
              return view;
          }
      }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.WorktreeActivated:
    case WorkbenchDispatchKind.WorktreeCreateRequested:
    case WorkbenchDispatchKind.WorktreeCreateSucceeded:
    case WorkbenchDispatchKind.WorktreeCreateFailed:
    case WorkbenchDispatchKind.WorktreeRenamed:
    case WorkbenchDispatchKind.WorktreeRemoved:
    case WorkbenchDispatchKind.Tabs:
    case WorkbenchDispatchKind.EditorBuffers:
    case WorkbenchDispatchKind.Diff:
      return view;
  }
}
