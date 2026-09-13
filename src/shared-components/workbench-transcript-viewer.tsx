"use client";

import { useState } from "react";
import { loadAssessmentAgentTranscriptPage } from "@/app/dashboard/actions";
import { loadBusinessAgentTranscriptPage } from "@/app/org/[orgSlug]/actions";
import { DashboardAudience } from "@/lib/enums/assessments";
import {
  AgentHistoryStatus,
  AgentMessageListMode,
} from "@/lib/enums/workbench";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toAgentMessagesFromTranscriptRows } from "@/lib/helpers/workbench/to-agent-messages-from-transcript-rows";
import type { ActionResult } from "@/lib/types/api";
import type {
  AgentTranscriptPage,
  AgentTranscriptRow,
  WorkbenchSessionSummary,
} from "@/lib/types/workbench";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { AgentMessageList } from "@/shared-components/agent-message-list";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchTranscriptViewerProps =
  | {
      audience: DashboardAudience.Business;
      organizationId: string;
      assessmentId: string;
      sessions: readonly WorkbenchSessionSummary[];
    }
  | {
      audience: DashboardAudience.Candidate;
      sessions: readonly WorkbenchSessionSummary[];
    };

// Rows accumulate across pages so a tool result on one page still completes
// the tool use that arrived on the next; the messages are derived from them.
type LoadedTranscript = {
  agentSessionId: string;
  rows: readonly AgentTranscriptRow[];
  nextBeforeOrdinal: number | null;
  historyStatus: AgentHistoryStatus;
};

type LoadPageInput = {
  agentSessionId: string;
  beforeOrdinal: number | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The line the picker shows for one session. */
function toSessionLabel(session: WorkbenchSessionSummary): string {
  const worktree = session.worktreeName ?? "deleted worktree";
  return `${session.title} · ${worktree} · ${pluralize(session.turnCount, "turn")}`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Nothing loads until a session is picked: the list is one of several panels on
// a page, and most readers will never open it. Paging is the same "load
// earlier" control the live chat uses, minus the composer and the socket.
/** A read-only, paged view of any of the candidate's agent session transcripts. */
export function WorkbenchTranscriptViewer(
  props: WorkbenchTranscriptViewerProps,
) {
  const [loaded, setLoaded] = useState<LoadedTranscript | null>(null);

  const fetchPage = ({
    agentSessionId,
    beforeOrdinal,
  }: LoadPageInput): Promise<ActionResult<AgentTranscriptPage>> =>
    props.audience === DashboardAudience.Business
      ? loadBusinessAgentTranscriptPage({
          organizationId: props.organizationId,
          assessmentId: props.assessmentId,
          agentSessionId,
          beforeOrdinal,
        })
      : loadAssessmentAgentTranscriptPage({ agentSessionId, beforeOrdinal });

  const handleSelectSession = async (agentSessionId: string): Promise<void> => {
    setLoaded({
      agentSessionId,
      rows: [],
      nextBeforeOrdinal: null,
      historyStatus: AgentHistoryStatus.Loading,
    });

    const result = await fetchPage({ agentSessionId, beforeOrdinal: null });

    // A slower response for a session the reader has already left is dropped.
    setLoaded((current) => {
      if (current === null || current.agentSessionId !== agentSessionId) {
        return current;
      }
      if (!result.ok) {
        return { ...current, historyStatus: AgentHistoryStatus.Failed };
      }
      return {
        agentSessionId,
        rows: result.data.entries,
        nextBeforeOrdinal: result.data.nextBeforeOrdinal,
        historyStatus:
          result.data.nextBeforeOrdinal === null
            ? AgentHistoryStatus.Complete
            : AgentHistoryStatus.Idle,
      };
    });
  };

  const handleLoadEarlier = async (): Promise<void> => {
    if (loaded === null) return;
    const { agentSessionId, nextBeforeOrdinal } = loaded;

    setLoaded({ ...loaded, historyStatus: AgentHistoryStatus.Loading });
    const result = await fetchPage({
      agentSessionId,
      beforeOrdinal: nextBeforeOrdinal,
    });

    setLoaded((current) => {
      if (current === null || current.agentSessionId !== agentSessionId) {
        return current;
      }
      if (!result.ok) {
        return { ...current, historyStatus: AgentHistoryStatus.Failed };
      }
      return {
        ...current,
        rows: [...current.rows, ...result.data.entries],
        nextBeforeOrdinal: result.data.nextBeforeOrdinal,
        historyStatus:
          result.data.nextBeforeOrdinal === null
            ? AgentHistoryStatus.Complete
            : AgentHistoryStatus.Idle,
      };
    });
  };

  if (props.sessions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No agent sessions were opened.
      </p>
    );
  }

  const messages =
    loaded === null
      ? []
      : toAgentMessagesFromTranscriptRows({
          agentSessionId: loaded.agentSessionId,
          rows: loaded.rows,
        });
  // Taken from the rows, not the messages: the oldest row may be a tool result
  // that folded into a card rather than becoming a message of its own.
  const oldestLoadedOrdinal =
    loaded === null || loaded.rows.length === 0
      ? null
      : Math.min(...loaded.rows.map((row) => row.ordinal));

  return (
    <div className="flex flex-col gap-3">
      <Select
        value={loaded?.agentSessionId ?? ""}
        onValueChange={handleSelectSession}
      >
        <SelectTrigger
          className="w-full cursor-pointer"
          aria-label="Agent session"
        >
          <SelectValue placeholder="Choose a session to read" />
        </SelectTrigger>
        <SelectContent>
          {props.sessions.map((session) => (
            <SelectItem
              key={session.id}
              value={session.id}
              className="cursor-pointer"
            >
              {toSessionLabel(session)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {loaded === null ? null : (
        <div className="flex h-96 flex-col rounded-md border">
          <AgentMessageList
            mode={AgentMessageListMode.ReadOnly}
            messages={messages}
            historyStatus={loaded.historyStatus}
            oldestLoadedOrdinal={oldestLoadedOrdinal}
            onLoadEarlier={handleLoadEarlier}
          />
        </div>
      )}
    </div>
  );
}
