"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  confirmAssessmentWorktreeMaterialized,
  deleteAssessmentWorktree,
} from "@/app/dashboard/actions";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  ControlServerFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchSocketHandle,
  WorktreeCommands,
  WorktreeRemoveBlocked,
} from "@/lib/types/workbench";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseWorktreeCommandsInput = {
  assessmentId: string;
  socket: WorkbenchSocketHandle;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The daemon is the only edge that sees the working tree, so it owns the
// materialized commit, the delete guard's counts, and when a remove is real; the
// browser sends the intent and folds the frame that answers it.
/** Drive worktree materialize and delete against the daemon, resolving each by its control frame. */
export function useWorktreeCommands({
  assessmentId,
  socket,
}: UseWorktreeCommandsInput): WorktreeCommands {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const [blockedRemoval, setBlockedRemoval] =
    useState<WorktreeRemoveBlocked | null>(null);

  const sendRemove = useCallback(
    (worktreeId: string, force: boolean): void => {
      socket.send({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        requestId: crypto.randomUUID(),
        kind: ControlClientFrameKind.WorktreeRemove,
        payload: { worktreeId, force },
      });
    },
    [socket],
  );

  const remove = useCallback(
    (worktreeId: string): void => sendRemove(worktreeId, false),
    [sendRemove],
  );

  const confirmForcedRemove = useCallback((): void => {
    setBlockedRemoval((current) => {
      if (current !== null) sendRemove(current.worktreeId, true);
      return null;
    });
  }, [sendRemove]);

  const dismissBlocked = useCallback((): void => setBlockedRemoval(null), []);

  // Stable across every render so the shell's one control subscription is not
  // torn down and re-attached: nothing it reads is state, only the frame.
  const handleControlFrame = useCallback(
    (frame: WorkbenchServerFrame): void => {
      if (frame.channel !== WorkbenchChannel.Control) return;

      switch (frame.kind) {
        // The concrete starting commit only exists in the sandbox; relay it back
        // so a rebuilt sandbox cuts the branch from the same place. Replay-inert.
        case ControlServerFrameKind.WorktreeMaterialized:
          void confirmAssessmentWorktreeMaterialized({
            worktreeId: frame.payload.worktreeId,
            headSha: frame.payload.headSha,
          });
          return;

        case ControlServerFrameKind.WorktreeRemoveBlocked:
          setBlockedRemoval(frame.payload);
          return;

        // The daemon has torn down the runtime and the git worktree; soft-delete
        // the row so the branch survives, then drop it from the rail.
        case ControlServerFrameKind.WorktreeRemoved: {
          const { worktreeId } = frame.payload;
          void deleteAssessmentWorktree({ assessmentId, worktreeId }).then(
            (result) => {
              if (!result.ok) {
                toast.error("That worktree could not be deleted", {
                  description: result.error.message,
                });
                return;
              }
              dispatch({
                kind: WorkbenchDispatchKind.WorktreeRemoved,
                worktreeId,
              });
            },
          );
          return;
        }

        default:
          return;
      }
    },
    [assessmentId, dispatch],
  );

  return {
    handleControlFrame,
    remove,
    confirmForcedRemove,
    dismissBlocked,
    blockedRemoval,
  };
}
