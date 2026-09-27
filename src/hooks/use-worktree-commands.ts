"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  confirmAssessmentWorktreeMaterialized,
  deleteAssessmentWorktree,
} from "@/app/dashboard/actions";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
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

/** Each worktree with a remove in flight, keyed to the request that asked for it. */
type RemovalRequestIds = Readonly<Record<string, string>>;

type RemovalUpdate = (current: RemovalRequestIds) => RemovalRequestIds;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The daemon is the only edge that sees the working tree, so it owns the
// materialized commit, the delete guard's counts, and when a remove is real; the
// browser sends the intent and folds the frame that answers it. A worktree reads
// as removing from the click until the delete lands, and is restored by a guard,
// a daemon error, or a failed delete.
/** Drive worktree materialize and delete against the daemon, resolving each by its control frame. */
export function useWorktreeCommands({
  assessmentId,
  socket,
}: UseWorktreeCommandsInput): WorktreeCommands {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const [blockedRemoval, setBlockedRemoval] =
    useState<WorktreeRemoveBlocked | null>(null);
  // Mirrored in a ref so the frame handler can match a daemon error to its
  // worktree without reading state, which would unsettle its identity.
  const removalRequestIdsRef = useRef<RemovalRequestIds>({});
  const [removalRequestIds, setRemovalRequestIds] = useState<RemovalRequestIds>(
    {},
  );

  const removingWorktreeIds = useMemo(
    () => new Set(Object.keys(removalRequestIds)),
    [removalRequestIds],
  );

  const updateRemovals = useCallback((update: RemovalUpdate): void => {
    const next = update(removalRequestIdsRef.current);
    removalRequestIdsRef.current = next;
    setRemovalRequestIds(next);
  }, []);

  const settleRemoval = useCallback(
    (worktreeId: string): void =>
      updateRemovals((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => id !== worktreeId),
        ),
      ),
    [updateRemovals],
  );

  const sendRemove = useCallback(
    (worktreeId: string, force: boolean): void => {
      const requestId = crypto.randomUUID();
      updateRemovals((current) => ({ ...current, [worktreeId]: requestId }));
      socket.send({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        requestId,
        kind: ControlClientFrameKind.WorktreeRemove,
        payload: { worktreeId, force },
      });
    },
    [socket, updateRemovals],
  );

  const remove = useCallback(
    (worktreeId: string): void => sendRemove(worktreeId, false),
    [sendRemove],
  );

  const confirmForcedRemove = useCallback((): void => {
    if (blockedRemoval !== null) sendRemove(blockedRemoval.worktreeId, true);
    setBlockedRemoval(null);
  }, [blockedRemoval, sendRemove]);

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
          settleRemoval(frame.payload.worktreeId);
          setBlockedRemoval(frame.payload);
          return;

        // The daemon answers a remove it could not finish with an error naming
        // the request, which is the only way back to the worktree it was for.
        case ControlServerFrameKind.Error: {
          const { requestId, message } = frame.payload;
          const worktreeId = Object.entries(removalRequestIdsRef.current).find(
            ([, pending]) => pending === requestId,
          )?.[0];
          if (worktreeId === undefined) return;

          settleRemoval(worktreeId);
          toast.error("That worktree could not be deleted", {
            description: message,
          });
          return;
        }

        // The daemon has torn down the runtime and the git worktree; soft-delete
        // the row so the branch survives, then drop it from the rail. A dropped
        // connection rejects instead of returning a failed result, so null
        // restores the row the same way.
        case ControlServerFrameKind.WorktreeRemoved: {
          const { worktreeId } = frame.payload;
          void deleteAssessmentWorktree({ assessmentId, worktreeId })
            .catch(() => null)
            .then((result) => {
              settleRemoval(worktreeId);
              if (result === null || !result.ok) {
                toast.error("That worktree could not be deleted", {
                  description:
                    result === null
                      ? ACTION_FALLBACK_ERROR_MESSAGE
                      : result.error.message,
                });
                return;
              }
              dispatch({
                kind: WorkbenchDispatchKind.WorktreeRemoved,
                worktreeId,
              });
            });
          return;
        }

        default:
          return;
      }
    },
    [assessmentId, dispatch, settleRemoval],
  );

  return {
    handleControlFrame,
    remove,
    confirmForcedRemove,
    dismissBlocked,
    blockedRemoval,
    removingWorktreeIds,
  };
}
