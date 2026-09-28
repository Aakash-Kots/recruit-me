import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
} from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  ControlServerFrameKind,
  SandboxPurpose,
  WorkbenchChannel,
  WorkbenchErrorCode,
} from "@/lib/enums/workbench";
import { workbenchClientFrameSchema } from "@/lib/schemas";
import type { AgentChannel } from "../agent/agent-channel.ts";
import type { SetupTokenFlow } from "../agent-credential/setup-token-flow.ts";
import type { FsChannel } from "../fs/fs-channel.ts";
import type { PortWatcher } from "../preview/port-watcher.ts";
import type { TerminalChannel } from "../pty/terminal-channel.ts";
import type { WorktreeManager } from "../worktree/worktree-manager.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "./broadcast.ts";
import type { WorkbenchSocket } from "./connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RouteClientFrameInput = {
  socket: WorkbenchSocket;
  raw: string;
  broadcaster: Broadcaster;
  terminals: TerminalChannel;
  agents: AgentChannel;
  worktrees: WorktreeManager;
  portWatcher: PortWatcher;
  setupToken: SetupTokenFlow;
  fs: FsChannel;
  readMode: () => SandboxPurpose;
};

type PublishErrorInput = {
  broadcaster: Broadcaster;
  requestId: string | null;
  code: string;
  message: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MALFORMED_FRAME_CODE = "MALFORMED_FRAME";

const FOLLOW_UP_UNSUPPORTED_MESSAGE =
  "The follow-up workbench has no agent or extra worktrees";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseFrame(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function publishError({
  broadcaster,
  requestId,
  code,
  message,
}: PublishErrorInput): void {
  broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    seq,
    kind: ControlServerFrameKind.Error,
    payload: { requestId, code, message },
  }));
}

// /////////////////////////////////////////////
/* Router */
// /////////////////////////////////////////////

// A malformed frame is answered and dropped rather than thrown on: the socket
// is a candidate's browser, and one bad message must not take the daemon down.
/** Validate one client frame and dispatch it to the channel it names. */
export function routeClientFrame({
  socket,
  raw,
  broadcaster,
  terminals,
  agents,
  worktrees,
  portWatcher,
  setupToken,
  fs,
  readMode,
}: RouteClientFrameInput): void {
  const parsed = workbenchClientFrameSchema.safeParse(parseFrame(raw));
  if (!parsed.success) {
    publishError({
      broadcaster,
      requestId: null,
      code: MALFORMED_FRAME_CODE,
      message: "The frame could not be read",
    });
    return;
  }

  const frame = parsed.data;

  // A follow-up box has one worktree, no agent and no credential: anything that
  // would create, remove or drive one is answered here rather than half-run.
  if (readMode() === SandboxPurpose.FollowUp) {
    const isUnsupported =
      frame.channel === WorkbenchChannel.Agent ||
      (frame.channel === WorkbenchChannel.Control &&
        (frame.kind === ControlClientFrameKind.ClaudeConnectStart ||
          frame.kind === ControlClientFrameKind.ClaudeDisconnect ||
          frame.kind === ControlClientFrameKind.WorktreeMaterialize ||
          frame.kind === ControlClientFrameKind.WorktreeRemove ||
          (frame.kind === ControlClientFrameKind.Attach &&
            frame.payload.channel === WorkbenchChannel.Agent)));
    if (isUnsupported) {
      publishError({
        broadcaster,
        requestId: frame.requestId,
        code: WorkbenchErrorCode.FollowUpUnsupported,
        message: FOLLOW_UP_UNSUPPORTED_MESSAGE,
      });
      return;
    }
  }
  switch (frame.channel) {
    case WorkbenchChannel.Control:
      switch (frame.kind) {
        case ControlClientFrameKind.Attach: {
          broadcaster.attachChannel({
            socket,
            ref: {
              channel: frame.payload.channel,
              channelId: frame.payload.channelId,
            },
            lastSeq: frame.payload.lastSeq,
          });
          // Replay makes the socket current; the driver claim rides the same
          // attach so a reconnecting driver reasserts its role in one round-trip.
          if (
            frame.payload.channel === WorkbenchChannel.Agent &&
            frame.payload.channelId !== null
          ) {
            agents.handleControlAttach({
              socket,
              agentSessionId: frame.payload.channelId,
              requestId: frame.requestId,
              claimDriver: frame.payload.claimDriver,
            });
          }
          // A page driver is claimed on the Control attach itself, so the one
          // tab that may mutate worktrees is the same that drives the sessions.
          if (frame.payload.channel === WorkbenchChannel.Control) {
            worktrees.handleControlAttach({
              socket,
              claimDriver: frame.payload.claimDriver,
            });
            // The listening set rides the same control channel, so a reconnecting
            // tab is handed the current ports beside the replayed worktree status.
            portWatcher.handleControlAttach({ socket });
          }
          return;
        }

        // An application-level keepalive during a long idle, distinct from the
        // protocol ping: it is proof the tab is still there.
        case ControlClientFrameKind.Heartbeat:
          socket.data.lastPongAt = Date.now();
          return;

        // Drives `claude setup-token` in its own PTY on the reserved channel.
        case ControlClientFrameKind.ClaudeConnectStart:
          setupToken.connect();
          return;

        // The at-rest revoke already ran; drop the live token without a reopen.
        case ControlClientFrameKind.ClaudeDisconnect:
          setupToken.disconnect();
          return;

        // Driver-gated: the manager itself rejects a non-driver socket, so the
        // router hands the command over without re-checking the seat here.
        case ControlClientFrameKind.WorktreeMaterialize:
          worktrees.materialize({
            socket,
            requestId: frame.requestId,
            worktreeId: frame.payload.worktreeId,
            slug: frame.payload.slug,
            branchName: frame.payload.branchName,
            baseRef: frame.payload.baseRef,
          });
          return;

        case ControlClientFrameKind.WorktreeRemove:
          worktrees.remove({
            socket,
            requestId: frame.requestId,
            worktreeId: frame.payload.worktreeId,
            force: frame.payload.force,
          });
          return;

        // Ungated: any tab may ask for the current git status of every worktree.
        case ControlClientFrameKind.WorktreeStatusRequest:
          worktrees.requestStatus();
          return;
      }

    // A missing arm here compiles and silently does nothing, since this returns
    // `void` — the reason every channel is written out rather than defaulted.
    case WorkbenchChannel.Terminal:
      // The setup-token PTY rides its own reserved channel, so its frames go to
      // the exchange rather than the shell manager that owns worktree ids.
      if (frame.channelId === WORKBENCH_SETUP_TOKEN_CHANNEL_ID) {
        setupToken.handleTerminalFrame({ socket, frame });
        return;
      }

      terminals.handleClientFrame({ socket, frame });
      return;

    case WorkbenchChannel.Agent:
      agents.handleClientFrame({ socket, frame });
      return;

    case WorkbenchChannel.Fs:
      fs.handleClientFrame({ socket, frame });
      return;
  }
}
