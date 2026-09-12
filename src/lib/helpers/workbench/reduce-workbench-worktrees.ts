import {
  WORKBENCH_BRANCH_PREFIX,
  WORKBENCH_WORKTREES_DIR,
} from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
  WorktreeLifecycle,
  WorktreeStatus,
} from "@/lib/enums/workbench";
import { slugifyWorktreeName } from "@/lib/helpers/workbench/slugify-worktree-name";
import {
  isPendingWorktreeId,
  toPendingWorktreeId,
} from "@/lib/helpers/workbench/to-pending-worktree-id";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type {
  WorkbenchDispatch,
  WorkbenchWorktreesView,
  WorktreeView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A worktree the daemon lists is already materialized, so a client that never
// saw it created adopts it as ready with no git status until the next frame.
/** Adopt a daemon-listed worktree the client has no richer view of yet. */
function toReadyWorktreeView(worktree: WorkbenchWorktree): WorktreeView {
  return {
    ...worktree,
    status: WorktreeStatus.Active,
    lifecycle: WorktreeLifecycle.Ready,
    git: null,
  };
}

// Keep the current selection when it still exists, else fall back to the default
// worktree, which every assessment always has, and only then to nothing.
/** The worktree that should be active given a preferred id and the live list. */
function selectActiveWorktreeId(
  worktrees: readonly WorktreeView[],
  preferred: string | null,
): string | null {
  if (preferred && worktrees.some((worktree) => worktree.id === preferred)) {
    return preferred;
  }
  return (
    worktrees.find((worktree) => worktree.isDefault)?.id ??
    worktrees[0]?.id ??
    null
  );
}

// The row either side of the one removed, so deleting the active worktree lands
// the candidate on its neighbor rather than snapping back to the default.
/** The id to fall back to when the removed worktree was the active one. */
function neighborWorktreeId(
  worktrees: readonly WorktreeView[],
  removedId: string,
): string | null {
  const index = worktrees.findIndex((worktree) => worktree.id === removedId);
  if (index === -1) return null;
  return worktrees[index + 1]?.id ?? worktrees[index - 1]?.id ?? null;
}

// Server truth is existence; the client's lifecycle and git are richer, so a
// listed worktree the client already tracks is kept as-is rather than flattened.
/** Fold a daemon worktree-list frame into the client's view without losing client-only state. */
function mergeStatusFrame(
  view: WorkbenchWorktreesView,
  serverWorktrees: readonly WorkbenchWorktree[],
): WorkbenchWorktreesView {
  const byId = new Map(view.worktrees.map((worktree) => [worktree.id, worktree]));
  const serverIds = new Set(serverWorktrees.map((worktree) => worktree.id));

  const listed = serverWorktrees.map(
    (worktree) => byId.get(worktree.id) ?? toReadyWorktreeView(worktree),
  );
  // A pending or still-materializing worktree the daemon has not listed yet
  // survives, so a create in flight is not dropped mid-materialize.
  const inFlight = view.worktrees.filter(
    (worktree) =>
      !serverIds.has(worktree.id) &&
      (isPendingWorktreeId(worktree.id) ||
        worktree.lifecycle !== WorktreeLifecycle.Ready),
  );
  const worktrees = [...listed, ...inFlight];

  return {
    ...view,
    worktrees,
    activeWorktreeId: selectActiveWorktreeId(worktrees, view.activeWorktreeId),
  };
}

/** Fold one transition into the worktree half of the workbench store. */
export function reduceWorkbenchWorktrees(
  view: WorkbenchWorktreesView,
  action: WorkbenchDispatch,
): WorkbenchWorktreesView {
  switch (action.kind) {
    case WorkbenchDispatchKind.WorktreeActivated:
      return view.worktrees.some(
        (worktree) =>
          worktree.id === action.worktreeId &&
          worktree.lifecycle === WorktreeLifecycle.Ready,
      )
        ? { ...view, activeWorktreeId: action.worktreeId }
        : view;

    case WorkbenchDispatchKind.WorktreeCreateRequested: {
      const pendingId = toPendingWorktreeId(view.nextPendingWorktreeIndex);
      const slug = slugifyWorktreeName(action.name);
      const pending: WorktreeView = {
        id: pendingId,
        name: action.name,
        slug,
        branchName: `${WORKBENCH_BRANCH_PREFIX}${slug}`,
        path: `${WORKBENCH_WORKTREES_DIR}/${slug}`,
        isDefault: false,
        createdFromSha: null,
        status: WorktreeStatus.Active,
        lifecycle: WorktreeLifecycle.Pending,
        git: null,
      };
      return {
        ...view,
        worktrees: [...view.worktrees, pending],
        nextPendingWorktreeIndex: view.nextPendingWorktreeIndex + 1,
      };
    }

    case WorkbenchDispatchKind.WorktreeCreateSucceeded: {
      const worktrees = view.worktrees.map((worktree) =>
        worktree.id === action.pendingId
          ? {
              ...action.worktree,
              status: WorktreeStatus.Active,
              lifecycle: WorktreeLifecycle.Materializing,
              git: worktree.git,
            }
          : worktree,
      );
      return {
        ...view,
        worktrees,
        activeWorktreeId:
          view.activeWorktreeId === action.pendingId
            ? action.worktree.id
            : view.activeWorktreeId,
      };
    }

    case WorkbenchDispatchKind.WorktreeCreateFailed: {
      const worktrees = view.worktrees.filter(
        (worktree) => worktree.id !== action.pendingId,
      );
      return {
        ...view,
        worktrees,
        activeWorktreeId: selectActiveWorktreeId(
          worktrees,
          view.activeWorktreeId === action.pendingId
            ? null
            : view.activeWorktreeId,
        ),
      };
    }

    case WorkbenchDispatchKind.WorktreeRenamed:
      return {
        ...view,
        worktrees: view.worktrees.map((worktree) =>
          worktree.id === action.worktreeId
            ? { ...worktree, name: action.name }
            : worktree,
        ),
      };

    case WorkbenchDispatchKind.WorktreeRemoved: {
      const target =
        view.activeWorktreeId === action.worktreeId
          ? neighborWorktreeId(view.worktrees, action.worktreeId)
          : view.activeWorktreeId;
      const worktrees = view.worktrees.filter(
        (worktree) => worktree.id !== action.worktreeId,
      );
      return {
        ...view,
        worktrees,
        activeWorktreeId: selectActiveWorktreeId(worktrees, target),
      };
    }

    case WorkbenchDispatchKind.SocketConnecting:
    case WorkbenchDispatchKind.SocketOpened:
    case WorkbenchDispatchKind.SocketClosed:
    case WorkbenchDispatchKind.TerminalOpenSent:
    case WorkbenchDispatchKind.TerminalViewed:
    case WorkbenchDispatchKind.TerminalRestartRequested:
    case WorkbenchDispatchKind.Tabs:
    case WorkbenchDispatchKind.EditorBuffers:
    case WorkbenchDispatchKind.Diff:
      return view;

    case WorkbenchDispatchKind.ServerFrame:
      switch (action.frame.channel) {
        case WorkbenchChannel.Control:
          switch (action.frame.kind) {
            case ControlServerFrameKind.Status:
              return mergeStatusFrame(view, action.frame.payload.worktrees);

            case ControlServerFrameKind.WorktreeMaterialized: {
              const { worktreeId, headSha } = action.frame.payload;
              return {
                ...view,
                worktrees: view.worktrees.map((worktree) =>
                  worktree.id === worktreeId
                    ? {
                        ...worktree,
                        lifecycle: WorktreeLifecycle.Ready,
                        createdFromSha: worktree.createdFromSha ?? headSha,
                      }
                    : worktree,
                ),
              };
            }

            case ControlServerFrameKind.WorktreeMaterializeFailed: {
              const { worktreeId } = action.frame.payload;
              return {
                ...view,
                worktrees: view.worktrees.map((worktree) =>
                  worktree.id === worktreeId
                    ? { ...worktree, lifecycle: WorktreeLifecycle.Failed }
                    : worktree,
                ),
              };
            }

            case ControlServerFrameKind.WorktreeGitStatus: {
              const byWorktreeId = new Map(
                action.frame.payload.statuses.map((status) => [
                  status.worktreeId,
                  status,
                ]),
              );
              return {
                ...view,
                worktrees: view.worktrees.map((worktree) => {
                  const git = byWorktreeId.get(worktree.id);
                  return git ? { ...worktree, git } : worktree;
                }),
              };
            }

            // The daemon's authoritative snapshot: keyed by worktree so the header
            // and rail read one worktree's advisory report without a scan.
            case ControlServerFrameKind.WorktreeSafety:
              return {
                ...view,
                safetyByWorktreeId: Object.fromEntries(
                  action.frame.payload.safety.map((safety) => [
                    safety.worktreeId,
                    safety,
                  ]),
                ),
              };

            // The removed frame drives the rail's confirm flow, the blocked frame
            // its guard dialog; the merge below reconciles the list either way.
            case ControlServerFrameKind.WorktreeRemoved:
            case ControlServerFrameKind.WorktreeRemoveBlocked:
            case ControlServerFrameKind.BootstrapProgress:
            case ControlServerFrameKind.ReplayGap:
            case ControlServerFrameKind.Error:
            case ControlServerFrameKind.AgentCredentialChanged:
              return view;
          }

        case WorkbenchChannel.Terminal:
        case WorkbenchChannel.Agent:
        case WorkbenchChannel.Fs:
          return view;
      }
  }
}
