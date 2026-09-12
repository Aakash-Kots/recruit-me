import {
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  EditorConflictResolution,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";
import type {
  EditorBuffersDispatch,
  EditorBuffersView,
  EditorBufferView,
  WorkbenchDispatch,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function withBuffer(
  view: EditorBuffersView,
  buffer: EditorBufferView,
): EditorBuffersView {
  return { ...view, [toEditorBufferKey(buffer)]: buffer };
}

// The reducer only ever advances a buffer it already holds; a response for a path
// the candidate has since closed lands on nothing and is dropped, never resurrected.
function reduceBuffersAction(
  view: EditorBuffersView,
  action: EditorBuffersDispatch,
): EditorBuffersView {
  const key = toEditorBufferKey(action);
  const buffer = view[key];

  switch (action.kind) {
    // Reopening a file that is already loaded keeps it and its edits; only a path
    // with no buffer yet gets the empty loading placeholder.
    case EditorBuffersDispatchKind.Opened:
      if (buffer !== undefined) return view;
      return withBuffer(view, {
        worktreeId: action.worktreeId,
        path: action.path,
        loadStatus: EditorBufferLoadStatus.Loading,
        content: "",
        savedContent: "",
        baseHash: "",
        mtimeMs: 0,
        isDirty: false,
        isSaving: false,
        conflict: null,
        languageName: null,
        errorMessage: null,
      });

    case EditorBuffersDispatchKind.Loaded:
      if (buffer === undefined) return view;
      return withBuffer(view, {
        ...buffer,
        loadStatus: EditorBufferLoadStatus.Loaded,
        content: action.content,
        savedContent: action.content,
        baseHash: action.contentHash,
        mtimeMs: action.mtimeMs,
        isDirty: false,
        conflict: null,
        languageName: action.languageName,
        errorMessage: null,
      });

    case EditorBuffersDispatchKind.LoadFailed:
      if (buffer === undefined) return view;
      return withBuffer(view, {
        ...buffer,
        loadStatus: EditorBufferLoadStatus.Error,
        errorMessage: action.message,
      });

    // Dirtiness is derived here, not in the view, so the tab dot and the close
    // guard read one boolean rather than diffing two strings on every render.
    case EditorBuffersDispatchKind.Edited: {
      if (buffer === undefined) return view;
      const isDirty = action.content !== buffer.savedContent;
      if (buffer.content === action.content && buffer.isDirty === isDirty) {
        return view;
      }
      return withBuffer(view, { ...buffer, content: action.content, isDirty });
    }

    case EditorBuffersDispatchKind.SaveStarted:
      if (buffer === undefined || buffer.isSaving) return view;
      return withBuffer(view, { ...buffer, isSaving: true });

    // The written content is whatever the buffer holds now; a save is fast enough
    // that treating the current content as saved matches what reached disk.
    case EditorBuffersDispatchKind.Saved:
      if (buffer === undefined) return view;
      return withBuffer(view, {
        ...buffer,
        savedContent: buffer.content,
        baseHash: action.contentHash,
        mtimeMs: action.mtimeMs,
        isSaving: false,
        isDirty: false,
        conflict: null,
      });

    case EditorBuffersDispatchKind.SaveConflicted:
      if (buffer === undefined) return view;
      return withBuffer(view, {
        ...buffer,
        isSaving: false,
        conflict: {
          theirsContent: action.theirsContent,
          theirsHash: action.theirsHash,
          theirsMtimeMs: action.theirsMtimeMs,
        },
      });

    // A clean buffer silently adopts the disk copy (the agent-edit reload); a
    // dirty one raises a conflict rather than throwing away the candidate's work.
    case EditorBuffersDispatchKind.ExternalChanged: {
      if (buffer === undefined) return view;
      if (buffer.isDirty) {
        return withBuffer(view, {
          ...buffer,
          conflict: {
            theirsContent: action.theirsContent,
            theirsHash: action.theirsHash,
            theirsMtimeMs: action.theirsMtimeMs,
          },
        });
      }
      return withBuffer(view, {
        ...buffer,
        content: action.theirsContent,
        savedContent: action.theirsContent,
        baseHash: action.theirsHash,
        mtimeMs: action.theirsMtimeMs,
        isDirty: false,
        conflict: null,
      });
    }

    // Keep-mine advances the base hash to the disk copy so the next write wins;
    // take-theirs replaces the buffer with what the daemon read back.
    case EditorBuffersDispatchKind.ConflictResolved: {
      if (buffer === undefined || buffer.conflict === null) return view;
      const { conflict } = buffer;
      if (action.resolution === EditorConflictResolution.TakeTheirs) {
        return withBuffer(view, {
          ...buffer,
          content: conflict.theirsContent,
          savedContent: conflict.theirsContent,
          baseHash: conflict.theirsHash,
          mtimeMs: conflict.theirsMtimeMs,
          isDirty: false,
          isSaving: false,
          conflict: null,
        });
      }
      return withBuffer(view, {
        ...buffer,
        baseHash: conflict.theirsHash,
        mtimeMs: conflict.theirsMtimeMs,
        isDirty: buffer.content !== buffer.savedContent,
        isSaving: false,
        conflict: null,
      });
    }

    case EditorBuffersDispatchKind.Closed: {
      if (buffer === undefined) return view;
      const { [key]: _dropped, ...rest } = view;
      return rest;
    }
  }
}

// A separate slice from the tabs it shadows: a buffer is worktree-scoped and holds
// megabytes of text, so it lives beside the tab strip rather than inside it.
/** Fold one transition into the editor-buffers half of the workbench store. */
export function reduceEditorBuffers(
  view: EditorBuffersView,
  action: WorkbenchDispatch,
): EditorBuffersView {
  switch (action.kind) {
    case WorkbenchDispatchKind.EditorBuffers:
      return reduceBuffersAction(view, action.action);

    // A removed worktree takes its buffers with it, the same moment its tabs go,
    // rather than leaving orphaned text keyed to an id nothing can reopen.
    case WorkbenchDispatchKind.WorktreeRemoved: {
      const survivors = Object.entries(view).filter(
        ([, buffer]) => buffer.worktreeId !== action.worktreeId,
      );
      if (survivors.length === Object.keys(view).length) return view;
      return Object.fromEntries(survivors);
    }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.ServerFrame:
    case WorkbenchDispatchKind.WorktreeActivated:
    case WorkbenchDispatchKind.WorktreeCreateRequested:
    case WorkbenchDispatchKind.WorktreeCreateSucceeded:
    case WorkbenchDispatchKind.WorktreeCreateFailed:
    case WorkbenchDispatchKind.WorktreeRenamed:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.Tabs:
    case WorkbenchDispatchKind.Diff:
      return view;
  }
}
