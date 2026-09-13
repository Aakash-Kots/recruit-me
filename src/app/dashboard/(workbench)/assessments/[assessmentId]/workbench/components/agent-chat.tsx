"use client";

import { UsersThree } from "@phosphor-icons/react";
import { useCallback, useEffect } from "react";
import { AgentComposer } from "./agent-composer";
import { AgentStatusLine } from "./agent-status-line";
import {
  AgentMessageListMode,
  AgentSessionDispatchKind,
  AgentSessionStatus,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { describeAgentActivity } from "@/lib/helpers/workbench/describe-agent-activity";
import type {
  AgentSessionChatView,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { AgentMessageList } from "@/shared-components/agent-message-list";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentChatProps = {
  agentSessionId: string;
  socket: WorkbenchSocketHandle;
  /** Pages one screen further back; owned by the shell, which holds the cursor. */
  onLoadEarlier: (agentSessionId: string) => void;
};

type TakeoverBannerProps = {
  onTakeOver: () => void;
};

type SessionErrorLineProps = {
  message: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Shown instead of the composer, not above it: a second tab that could still
// type would send prompts the daemon is about to refuse.
function TakeoverBanner({ onTakeOver }: TakeoverBannerProps) {
  return (
    <div className="border-border m-4 flex items-center gap-3 rounded-md border p-3">
      <UsersThree
        aria-hidden
        className="text-muted-foreground size-4 shrink-0"
      />
      <p className="text-muted-foreground flex-1 text-sm text-pretty">
        This session is open in another tab, which is the one driving it.
      </p>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="cursor-pointer"
        onClick={onTakeOver}
      >
        Take over
      </Button>
    </div>
  );
}

function SessionErrorLine({ message }: SessionErrorLineProps) {
  return (
    <p role="alert" className="text-destructive px-4 pb-2 text-xs text-pretty">
      {message}
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One agent session: its transcript, what it is doing, and the box to reply in. */
export function AgentChat({
  agentSessionId,
  socket,
  onLoadEarlier,
}: AgentChatProps) {
  const dispatch = useAgentSessionsStore((state) => state.dispatch);
  const session = useAgentSessionsStore(
    (state): AgentSessionChatView | undefined => state.sessions[agentSessionId],
  );
  const hasUnseenActivity = session?.hasUnseenActivity === true;

  // The external system is the reader's attention: a turn that ends while this
  // session is the one on screen has already been seen.
  useEffect(() => {
    if (!hasUnseenActivity) return;

    dispatch({
      kind: AgentSessionDispatchKind.SessionViewed,
      agentSessionId,
    });
  }, [agentSessionId, dispatch, hasUnseenActivity]);

  const handleLoadEarlier = useCallback((): void => {
    onLoadEarlier(agentSessionId);
  }, [agentSessionId, onLoadEarlier]);

  if (session === undefined) return null;

  const activity = describeAgentActivity(session);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AgentMessageList
        mode={AgentMessageListMode.Live}
        messages={session.messages}
        isRunning={session.status === AgentSessionStatus.Running}
        historyStatus={session.historyStatus}
        oldestLoadedOrdinal={session.oldestLoadedOrdinal}
        onLoadEarlier={handleLoadEarlier}
      />

      {activity === null ? null : <AgentStatusLine copy={activity} />}
      {session.lastError === null ? null : (
        <SessionErrorLine message={session.lastError.message} />
      )}

      {session.isDriver ? (
        <AgentComposer session={session} socket={socket} />
      ) : (
        <TakeoverBanner
          onTakeOver={() =>
            socket.attachChannel({
              channelRef: {
                channel: WorkbenchChannel.Agent,
                channelId: session.id,
              },
              claimDriver: true,
            })
          }
        />
      )}
    </div>
  );
}
