import {
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type {
  WorkbenchDispatch,
  WorkbenchWorktreesView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keep the current selection when it still exists, else fall back to the default
// worktree, and only then to nothing.
/** The worktree that should be active given a preferred id and the live list. */
function selectActiveWorktreeId(
  worktrees: readonly WorkbenchWorktree[],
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

// The daemon's status frame is the only source: the follow-up box checks out
// one worktree and the client never creates, renames, or removes one.
/** Fold one transition into the worktree half of the workbench store. */
export function reduceWorkbenchWorktrees(
  view: WorkbenchWorktreesView,
  action: WorkbenchDispatch,
): WorkbenchWorktreesView {
  if (
    action.kind !== WorkbenchDispatchKind.ServerFrame ||
    action.frame.channel !== WorkbenchChannel.Control ||
    action.frame.kind !== ControlServerFrameKind.Status
  ) {
    return view;
  }

  const { worktrees } = action.frame.payload;
  return {
    worktrees,
    activeWorktreeId: selectActiveWorktreeId(worktrees, view.activeWorktreeId),
  };
}
