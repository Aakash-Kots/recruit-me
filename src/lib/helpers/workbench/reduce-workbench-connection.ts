import {
  WORKBENCH_WS_CLOSE_FORBIDDEN,
  WORKBENCH_WS_CLOSE_HEARTBEAT_TIMEOUT,
  WORKBENCH_WS_CLOSE_SANDBOX_GONE,
  WORKBENCH_WS_CLOSE_UNAUTHORIZED,
} from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchConnection, WorkbenchDispatch } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The daemon's own close reason is preferred when it sends one; these cover the
// codes a browser can raise on its own, where there is no reason string at all.
const CLOSE_CODE_MESSAGES: Record<number, string> = {
  [WORKBENCH_WS_CLOSE_UNAUTHORIZED]: "The workbench connection expired",
  [WORKBENCH_WS_CLOSE_FORBIDDEN]: "This workbench belongs to someone else",
  [WORKBENCH_WS_CLOSE_SANDBOX_GONE]: "The workbench sandbox is no longer running",
  [WORKBENCH_WS_CLOSE_HEARTBEAT_TIMEOUT]: "The workbench stopped responding",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A forbidden close is the one the client must never retry, so it is the one
// close that ends in `failed` rather than in `reconnecting`.
/** Fold one transition into the socket half of the workbench store. */
export function reduceWorkbenchConnection(
  connection: WorkbenchConnection,
  action: WorkbenchDispatch,
): WorkbenchConnection {
  switch (action.kind) {
    case WorkbenchDispatchKind.SocketConnecting:
      return {
        ...connection,
        socketStatus:
          action.attempt === 0
            ? WorkbenchConnectionStatus.Connecting
            : WorkbenchConnectionStatus.Reconnecting,
        reconnectAttempt: action.attempt,
      };

    case WorkbenchDispatchKind.SocketOpened:
      return {
        ...connection,
        socketStatus: WorkbenchConnectionStatus.Connected,
        lastErrorMessage: null,
        reconnectAttempt: 0,
      };

    case WorkbenchDispatchKind.SocketClosed:
      return {
        ...connection,
        socketStatus:
          action.code === WORKBENCH_WS_CLOSE_FORBIDDEN
            ? WorkbenchConnectionStatus.Failed
            : WorkbenchConnectionStatus.Reconnecting,
        lastErrorMessage:
          action.reason ?? CLOSE_CODE_MESSAGES[action.code] ?? null,
      };

    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        case WorkbenchChannel.Control:
          return action.frame.kind === ControlServerFrameKind.Error
            ? { ...connection, lastErrorMessage: action.frame.payload.message }
            : connection;

        case WorkbenchChannel.Terminal:
          return connection;
      }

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
      return connection;
  }
}
