import { AgentClientFrameKind, WorkbenchChannel } from "@/lib/enums/workbench";
import type { WorkbenchClientFrame } from "@/lib/schemas";
import type { WorkbenchSocket } from "../ws/connection.ts";
import type { AgentSessionSupervisor } from "./agent-session-supervisor.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentClientFrame = Extract<
  WorkbenchClientFrame,
  { channel: WorkbenchChannel.Agent }
>;

type HandleClientFrameInput = {
  socket: WorkbenchSocket;
  frame: AgentClientFrame;
};

type HandleControlAttachInput = {
  socket: WorkbenchSocket;
  agentSessionId: string;
  requestId: string;
  claimDriver: boolean;
};

type CreateAgentChannelInput = {
  supervisor: AgentSessionSupervisor;
};

/** The `agent` channel: turns a driver's frames into supervisor commands. */
export type AgentChannel = {
  handleClientFrame: (input: HandleClientFrameInput) => void;
  handleControlAttach: (input: HandleControlAttachInput) => void;
};

// /////////////////////////////////////////////
/* Channel */
// /////////////////////////////////////////////

// The supervisor owns every session and its Claude process; this only maps the
// three client commands onto it and lets the router announce a driver claim.
/** Wire one daemon's agent sessions to the socket commands that drive them. */
export function createAgentChannel({
  supervisor,
}: CreateAgentChannelInput): AgentChannel {
  return {
    handleControlAttach: ({ socket, agentSessionId, requestId, claimDriver }) => {
      supervisor.handleAttach({ socket, agentSessionId, requestId, claimDriver });
    },

    handleClientFrame: ({ socket, frame }) => {
      const agentSessionId = frame.channelId;
      const requestId = frame.requestId;

      switch (frame.kind) {
        case AgentClientFrameKind.Prompt:
          supervisor.submitPrompt({
            socket,
            agentSessionId,
            requestId,
            text: frame.payload.text,
            composeMs: frame.payload.composeMs,
            pastedCharCount: frame.payload.pastedCharCount,
          });
          return;

        case AgentClientFrameKind.Interrupt:
          supervisor.interruptTurn({ socket, agentSessionId, requestId });
          return;

        case AgentClientFrameKind.Close:
          supervisor.closeSession({ socket, agentSessionId, requestId });
          return;
      }
    },
  };
}
