import {
  DiffLoadStatus,
  WorkbenchDiffDispatchKind,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type {
  DiffFilePair,
  WorkbenchDiffDispatch,
  WorkbenchDiffView,
  WorkbenchDispatch,
  WorktreeDiffState,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_WORKTREE_DIFF: WorktreeDiffState = {
  status: DiffLoadStatus.Idle,
  baselineSha: null,
  files: [],
  selectedPath: null,
  lastRefresh: null,
  isRefreshPending: false,
  fileContentByPath: {},
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function withWorktreeDiff(
  view: WorkbenchDiffView,
  worktreeId: string,
  next: WorktreeDiffState,
): WorkbenchDiffView {
  return {
    ...view,
    byWorktreeId: { ...view.byWorktreeId, [worktreeId]: next },
  };
}

function withFilePair(
  view: WorkbenchDiffView,
  worktreeId: string,
  path: string,
  pair: DiffFilePair,
): WorkbenchDiffView {
  const state = view.byWorktreeId[worktreeId] ?? EMPTY_WORKTREE_DIFF;
  return withWorktreeDiff(view, worktreeId, {
    ...state,
    fileContentByPath: { ...state.fileContentByPath, [path]: pair },
  });
}

function reduceDiffAction(
  view: WorkbenchDiffView,
  action: WorkbenchDiffDispatch,
): WorkbenchDiffView {
  switch (action.kind) {
    // The quick-open index rides the diff slice but not the per-worktree state:
    // it is a flat path list refreshed on files_changed, not a diff at all.
    case WorkbenchDiffDispatchKind.PathsListed:
      return {
        ...view,
        paths: { ...view.paths, [action.worktreeId]: action.paths },
      };

    // Keeps the current summary on screen while the recompute is in flight, so a
    // refresh dims rather than blanks the list the candidate is reading.
    case WorkbenchDiffDispatchKind.RefreshRequested: {
      const state = view.byWorktreeId[action.worktreeId] ?? EMPTY_WORKTREE_DIFF;
      return withWorktreeDiff(view, action.worktreeId, {
        ...state,
        status:
          state.status === DiffLoadStatus.Idle ? DiffLoadStatus.Loading : state.status,
        isRefreshPending: true,
        lastRefresh: { reason: action.reason, at: action.at },
      });
    }

    // A fresh summary clears the lazy pair cache, since a cached pair predates the
    // recompute; the selection survives only when its file is still in the list.
    case WorkbenchDiffDispatchKind.SummaryLoaded: {
      const state = view.byWorktreeId[action.worktreeId] ?? EMPTY_WORKTREE_DIFF;
      const selectionSurvives =
        state.selectedPath !== null &&
        action.files.some((file) => file.path === state.selectedPath);
      return withWorktreeDiff(view, action.worktreeId, {
        ...state,
        status: DiffLoadStatus.Loaded,
        baselineSha: action.baselineSha,
        files: action.files,
        selectedPath: selectionSurvives ? state.selectedPath : null,
        isRefreshPending: false,
        fileContentByPath: {},
      });
    }

    case WorkbenchDiffDispatchKind.SummaryFailed: {
      const state = view.byWorktreeId[action.worktreeId] ?? EMPTY_WORKTREE_DIFF;
      return withWorktreeDiff(view, action.worktreeId, {
        ...state,
        status: DiffLoadStatus.Error,
        isRefreshPending: false,
      });
    }

    case WorkbenchDiffDispatchKind.FileSelected: {
      const state = view.byWorktreeId[action.worktreeId] ?? EMPTY_WORKTREE_DIFF;
      if (state.selectedPath === action.path) return view;
      return withWorktreeDiff(view, action.worktreeId, {
        ...state,
        selectedPath: action.path,
      });
    }

    case WorkbenchDiffDispatchKind.FilePairLoading:
      return withFilePair(view, action.worktreeId, action.path, {
        baselineContent: "",
        currentContent: "",
        isBinary: false,
        loadStatus: DiffLoadStatus.Loading,
      });

    case WorkbenchDiffDispatchKind.FilePairLoaded:
      return withFilePair(view, action.worktreeId, action.path, {
        baselineContent: action.baselineContent,
        currentContent: action.currentContent,
        isBinary: action.isBinary,
        loadStatus: DiffLoadStatus.Loaded,
      });

    case WorkbenchDiffDispatchKind.FilePairFailed: {
      const existing =
        view.byWorktreeId[action.worktreeId]?.fileContentByPath[action.path];
      return withFilePair(view, action.worktreeId, action.path, {
        baselineContent: existing?.baselineContent ?? "",
        currentContent: existing?.currentContent ?? "",
        isBinary: existing?.isBinary ?? false,
        loadStatus: DiffLoadStatus.Error,
      });
    }
  }
}

// Keyed by worktree like the tab strip: each worktree diffs against its own
// baseline, and switching between them must restore the selection exactly.
/** Fold one transition into the diff half of the workbench store. */
export function reduceWorkbenchDiff(
  view: WorkbenchDiffView,
  action: WorkbenchDispatch,
): WorkbenchDiffView {
  switch (action.kind) {
    case WorkbenchDispatchKind.Diff:
      return reduceDiffAction(view, action.action);

    case WorkbenchDispatchKind.WorktreeRemoved: {
      if (
        !(action.worktreeId in view.byWorktreeId) &&
        !(action.worktreeId in view.paths)
      ) {
        return view;
      }
      return {
        byWorktreeId: Object.fromEntries(
          Object.entries(view.byWorktreeId).filter(
            ([worktreeId]) => worktreeId !== action.worktreeId,
          ),
        ),
        paths: Object.fromEntries(
          Object.entries(view.paths).filter(
            ([worktreeId]) => worktreeId !== action.worktreeId,
          ),
        ),
      };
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
    case WorkbenchDispatchKind.EditorBuffers:
      return view;
  }
}
