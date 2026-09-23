"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { loadAssessmentAgentTranscriptPage } from "@/app/dashboard/actions";
import { loadBusinessAgentTranscriptPage } from "@/app/org/[orgSlug]/actions";
import { DashboardAudience } from "@/lib/enums/assessments";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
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
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";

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

type TranscriptBoxProps = {
  sessionPicker?: ReactNode;
  children: ReactNode;
};

type TranscriptNoteProps = {
  children: ReactNode;
};

type TranscriptBodyProps = {
  loaded: LoadedTranscript | null;
  onLoadEarlier: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOKEN_COUNT_FORMAT = new Intl.NumberFormat("en", { notation: "compact" });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A sub-agent's totals land when its parent's Agent call returns, the same moment
// its model does, so tokens show only once the model is known.
/** The line the picker shows for one session, a sub-agent indented under its parent. */
function toSessionLabel(session: WorkbenchSessionSummary): string {
  if (session.parentAgentSessionId !== null) {
    const agentType = session.agentType ?? session.title;
    if (session.model === null) return `↳ ${agentType}`;
    const tokens = TOKEN_COUNT_FORMAT.format(
      session.inputTokens + session.outputTokens,
    );
    return `↳ ${agentType} · ${session.model} · ${tokens} tokens`;
  }
  const worktree = session.worktreeName ?? "deleted worktree";
  return `${session.title} · ${worktree} · ${pluralize(session.turnCount, "turn")}`;
}

// A sub-agent whose parent is not listed falls back to the top level, so no
// session ever drops out of the picker.
/** Order sessions so each parent is followed by the sub-agents it started. */
function toPickerOrder(
  sessions: readonly WorkbenchSessionSummary[],
): WorkbenchSessionSummary[] {
  const listedIds = new Set(sessions.map((session) => session.id));
  const isNested = (session: WorkbenchSessionSummary): boolean =>
    session.parentAgentSessionId !== null &&
    listedIds.has(session.parentAgentSessionId);
  return sessions
    .filter((session) => !isNested(session))
    .flatMap((parent) => [
      parent,
      ...sessions.filter(
        (session) =>
          isNested(session) && session.parentAgentSessionId === parent.id,
      ),
    ]);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TranscriptBox({ sessionPicker, children }: TranscriptBoxProps) {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <h3 className="shrink-0 text-sm font-semibold">Agent transcripts</h3>
        {sessionPicker}
      </ListBoxHeader>
      {children}
    </ListBox>
  );
}

function TranscriptNote({ children }: TranscriptNoteProps) {
  return (
    <p className="text-muted-foreground px-4 py-6 text-center text-sm">
      {children}
    </p>
  );
}

// A first page that failed has no rows either, but the list's own retry
// control handles it, so only loading and a truly empty session get a note.
function TranscriptBody({ loaded, onLoadEarlier }: TranscriptBodyProps) {
  if (loaded === null) {
    return <TranscriptNote>Choose a session to read its transcript.</TranscriptNote>;
  }
  if (loaded.rows.length === 0 && loaded.historyStatus === AgentHistoryStatus.Loading) {
    return <TranscriptNote>Loading transcript…</TranscriptNote>;
  }
  if (loaded.rows.length === 0 && loaded.historyStatus === AgentHistoryStatus.Complete) {
    return <TranscriptNote>This session has no messages.</TranscriptNote>;
  }

  const messages = toAgentMessagesFromTranscriptRows({
    agentSessionId: loaded.agentSessionId,
    rows: loaded.rows,
  });
  // Taken from the rows, not the messages: the oldest row may be a tool result
  // that folded into a card rather than becoming a message of its own.
  const oldestLoadedOrdinal =
    loaded.rows.length === 0
      ? null
      : Math.min(...loaded.rows.map((row) => row.ordinal));

  return (
    <div className="flex h-96 flex-col">
      <AgentMessageList
        mode={AgentMessageListMode.ReadOnly}
        messages={messages}
        historyStatus={loaded.historyStatus}
        oldestLoadedOrdinal={oldestLoadedOrdinal}
        onLoadEarlier={onLoadEarlier}
      />
    </div>
  );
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

  // A dropped connection rejects rather than returning a failed result, so both
  // outcomes land in the same failed state.
  const fetchPage = async ({
    agentSessionId,
    beforeOrdinal,
  }: LoadPageInput): Promise<ActionResult<AgentTranscriptPage> | null> => {
    try {
      return props.audience === DashboardAudience.Business
        ? await loadBusinessAgentTranscriptPage({
            organizationId: props.organizationId,
            assessmentId: props.assessmentId,
            agentSessionId,
            beforeOrdinal,
          })
        : await loadAssessmentAgentTranscriptPage({
            agentSessionId,
            beforeOrdinal,
          });
    } catch {
      return null;
    }
  };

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
      if (result === null || !result.ok) {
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
      if (result === null || !result.ok) {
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
      <TranscriptBox>
        <TranscriptNote>No agent sessions were opened.</TranscriptNote>
      </TranscriptBox>
    );
  }

  return (
    <TranscriptBox
      sessionPicker={
        <Select
          value={loaded?.agentSessionId ?? ""}
          onValueChange={handleSelectSession}
        >
          <SelectTrigger
            size="sm"
            className="bg-background min-w-0 cursor-pointer sm:w-80"
            aria-label="Agent session"
          >
            <SelectValue placeholder="Choose a session to read" />
          </SelectTrigger>
          <SelectContent>
            {toPickerOrder(props.sessions).map((session) => (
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
      }
    >
      <TranscriptBody loaded={loaded} onLoadEarlier={handleLoadEarlier} />
    </TranscriptBox>
  );
}
