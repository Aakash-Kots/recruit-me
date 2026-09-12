import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type {
  WorkbenchBootstrapView,
  WorkbenchDispatch,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `status` carries the stage too, so a client that reconnected past the
// progress frames it missed lands on the right stage without replaying them.
/** Fold one transition into the bootstrap half of the workbench store. */
export function reduceWorkbenchBootstrap(
  bootstrap: WorkbenchBootstrapView,
  action: WorkbenchDispatch,
): WorkbenchBootstrapView {
  switch (action.kind) {
    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        case WorkbenchChannel.Control:
          switch (action.frame.kind) {
            case ControlServerFrameKind.BootstrapProgress:
              return action.frame.payload;
            case ControlServerFrameKind.Status:
              return {
                stage: action.frame.payload.stage,
                detail:
                  action.frame.payload.stage === bootstrap.stage
                    ? bootstrap.detail
                    : null,
              };
            case ControlServerFrameKind.ReplayGap:
            case ControlServerFrameKind.Error:
              return bootstrap;
          }

        case WorkbenchChannel.Terminal:
          return bootstrap;
      }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.WorktreeActivated:
    case WorkbenchDispatchKind.WorktreeCreateRequested:
    case WorkbenchDispatchKind.WorktreeCreateSucceeded:
    case WorkbenchDispatchKind.WorktreeCreateFailed:
    case WorkbenchDispatchKind.WorktreeRenamed:
    case WorkbenchDispatchKind.WorktreeRemoved:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.Tabs:
    case WorkbenchDispatchKind.EditorBuffers:
    case WorkbenchDispatchKind.Diff:
      return bootstrap;
  }
}
