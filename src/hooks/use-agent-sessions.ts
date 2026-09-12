"use client";

import { useCallback, useEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { loadAssessmentAgentTranscriptPage } from "@/app/dashboard/actions";
import {
  AgentHistoryStatus,
  AgentSessionDispatchKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { isPendingAgentSessionId } from "@/lib/helpers/workbench/to-agent-session-id";
import type { WorkbenchSocketHandle } from "@/lib/types/workbench";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseAgentSessionsInput = {
  socket: WorkbenchSocketHandle;
  /** The session on screen, which is the one holding the driver seat. */
  activeAgentSessionId: string | null;
};

type LoadTranscriptPageInput = {
  agentSessionId: string;
  /** Null asks for the newest page; an ordinal pages further back. */
  beforeOrdinal: number | null;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Mounted by the shell rather than by the chat: a background session has to keep
// accumulating frames while its tab is unmounted, and losing its attachment
// would mean losing the turn it is halfway through.
/** Hold every open agent channel attached, and page each session's transcript. */
export function useAgentSessions({
  socket,
  activeAgentSessionId,
}: UseAgentSessionsInput): (agentSessionId: string) => void {
  const dispatch = useAgentSessionsStore((state) => state.dispatch);

  // Ids only, compared shallowly: the sessions themselves are rewritten on every
  // token, and none of those rewrites changes which channels are open.
  const agentSessionIds = useAgentSessionsStore(
    useShallow((state) =>
      Object.keys(state.sessions).filter((id) => !isPendingAgentSessionId(id)),
    ),
  );

  const unsubscribesRef = useRef(new Map<string, () => void>());

  const loadTranscriptPage = useCallback(
    async ({
      agentSessionId,
      beforeOrdinal,
    }: LoadTranscriptPageInput): Promise<void> => {
      dispatch({
        kind: AgentSessionDispatchKind.HistoryRequested,
        agentSessionId,
      });

      const result = await loadAssessmentAgentTranscriptPage({
        agentSessionId,
        beforeOrdinal,
      });

      if (!result.ok) {
        dispatch({
          kind: AgentSessionDispatchKind.HistoryFailed,
          agentSessionId,
        });
        return;
      }

      dispatch({
        kind: AgentSessionDispatchKind.HistoryLoaded,
        agentSessionId,
        page: result.data,
      });
    },
    [dispatch],
  );

  // The external system is the daemon's set of agent channels: every open
  // session stays attached, and only a closed one is let go.
  useEffect(() => {
    const unsubscribes = unsubscribesRef.current;

    for (const agentSessionId of agentSessionIds) {
      // Already attached sessions are skipped, so a tab switch re-runs this
      // loop without tearing down a channel mid-turn.
      if (unsubscribes.has(agentSessionId)) continue;

      unsubscribes.set(
        agentSessionId,
        socket.subscribeChannel({
          channelRef: {
            channel: WorkbenchChannel.Agent,
            channelId: agentSessionId,
          },
          claimDriver: agentSessionId === activeAgentSessionId,
        }),
      );
    }

    for (const [agentSessionId, unsubscribe] of unsubscribes) {
      if (agentSessionIds.includes(agentSessionId)) continue;

      unsubscribe();
      unsubscribes.delete(agentSessionId);
    }
  }, [activeAgentSessionId, agentSessionIds, socket]);

  useEffect(() => {
    const unsubscribes = unsubscribesRef.current;

    return () => {
      for (const unsubscribe of unsubscribes.values()) unsubscribe();
      unsubscribes.clear();
    };
  }, []);

  // The external system is the driver seat, which the daemon hands to whoever
  // asked last. It is claimed and never released: releasing it would hand the
  // session to a tab nobody is looking at.
  useEffect(() => {
    if (activeAgentSessionId === null) return;
    if (isPendingAgentSessionId(activeAgentSessionId)) return;

    socket.attachChannel({
      channelRef: {
        channel: WorkbenchChannel.Agent,
        channelId: activeAgentSessionId,
      },
      claimDriver: true,
    });
  }, [activeAgentSessionId, socket]);

  // The external system is Postgres: a session gets its newest page the first
  // time it is shown, rather than shipping twenty transcripts with the page.
  useEffect(() => {
    if (activeAgentSessionId === null) return;

    const session =
      useAgentSessionsStore.getState().sessions[activeAgentSessionId];
    if (session === undefined) return;
    if (session.historyStatus !== AgentHistoryStatus.Idle) return;
    if (isPendingAgentSessionId(activeAgentSessionId)) return;

    void loadTranscriptPage({
      agentSessionId: activeAgentSessionId,
      beforeOrdinal: null,
    });
  }, [activeAgentSessionId, loadTranscriptPage]);

  // The external system is the daemon's ring buffer: a gap means frames were
  // dropped, so the durable transcript is refetched and merged by ordinal.
  useEffect(() => {
    return useAgentSessionsStore.subscribe((state, previous) => {
      for (const [agentSessionId, session] of Object.entries(state.sessions)) {
        const before = previous.sessions[agentSessionId];
        if (
          before === undefined ||
          before.replayGeneration === session.replayGeneration
        ) {
          continue;
        }

        void loadTranscriptPage({ agentSessionId, beforeOrdinal: null });
      }
    });
  }, [loadTranscriptPage]);

  return useCallback(
    (agentSessionId: string): void => {
      const session =
        useAgentSessionsStore.getState().sessions[agentSessionId];
      if (session === undefined) return;
      if (session.historyStatus === AgentHistoryStatus.Loading) return;

      void loadTranscriptPage({
        agentSessionId,
        beforeOrdinal: session.oldestLoadedOrdinal,
      });
    },
    [loadTranscriptPage],
  );
}
