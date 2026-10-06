import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import type { WorkbenchWorktree } from "@/lib/schemas";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateWorktreeManagerInput = {
  broadcaster: Broadcaster;
};

/** The Control attach the manager watches for the page-driver claim. */
export type WorktreeControlAttachInput = {
  socket: WorkbenchSocket;
  claimDriver: boolean;
};

/** The daemon's settled worktree set and the one page-driver seat that may edit it. */
export type WorktreeManager = {
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** Whether this socket holds the page-driver seat, so the fs channel gates writes. */
  isDriver: (socket: WorkbenchSocket) => boolean;
  handleControlAttach: (input: WorktreeControlAttachInput) => void;
  /** Release the page-driver seat if this socket held it, so the next attach reclaims. */
  handleSocketClose: (socket: WorkbenchSocket) => void;
};

// /////////////////////////////////////////////
/* Manager */
// /////////////////////////////////////////////

// One page driver at a time gates every write, so two tabs on the same follow-up
// cannot save over each other; reads are ungated.
/** Create the owner of the sandbox's checked-out worktree and its page-driver seat. */
export function createWorktreeManager({
  broadcaster,
}: CreateWorktreeManagerInput): WorktreeManager {
  const worktreesById = new Map<string, WorkbenchWorktree>();
  let pageDriverSocket: WorkbenchSocket | null = null;

  // Replays the settled worktree set to a freshly attached client, since the one
  // bootstrap Status frame is eventually evicted from the control ring buffer.
  function publishReadyStatus(): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Status,
      payload: {
        stage: WorkbenchBootstrapStage.Ready,
        worktrees: [...worktreesById.values()],
      },
    }));
  }

  return {
    adoptWorktrees: (worktrees) => {
      for (const worktree of worktrees) {
        worktreesById.set(worktree.id, worktree);
      }
    },

    isDriver: (socket) => pageDriverSocket === socket,

    handleControlAttach: ({ socket, claimDriver }) => {
      if (claimDriver) pageDriverSocket = socket;
      // The worktree map is populated only once bootstrap is Ready, so a
      // non-empty map is exactly the settled state a re-attacher needs replayed.
      if (worktreesById.size > 0) publishReadyStatus();
    },

    handleSocketClose: (socket) => {
      if (pageDriverSocket === socket) pageDriverSocket = null;
    },
  };
}
