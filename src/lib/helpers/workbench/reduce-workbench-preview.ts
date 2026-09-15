import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchDispatch, WorkbenchPreviewView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A dead socket must never leave a stale server showing as running; the origin
// template outlives the socket, so only `ports` is cleared on close.
/** Fold one transition into the preview half of the workbench store. */
export function reduceWorkbenchPreview(
  preview: WorkbenchPreviewView,
  action: WorkbenchDispatch,
): WorkbenchPreviewView {
  switch (action.kind) {
    case WorkbenchDispatchKind.ServerFrame:
      return action.frame.channel === WorkbenchChannel.Control &&
        action.frame.kind === ControlServerFrameKind.Ports
        ? { ...preview, ports: action.frame.payload.ports }
        : preview;

    case WorkbenchDispatchKind.SocketClosed:
      return { ...preview, ports: [] };

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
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
      return preview;
  }
}
