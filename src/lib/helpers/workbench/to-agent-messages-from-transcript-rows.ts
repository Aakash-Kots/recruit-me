import {
  AgentMessageKind,
  AgentTranscriptEntryKind,
  ToolUseStatus,
} from "@/lib/enums/workbench";
import { toAgentMessageId } from "@/lib/helpers/workbench/to-agent-message-id";
import { toOutcomeNote } from "@/lib/helpers/workbench/to-outcome-note";
import { toSystemNoteViewKind } from "@/lib/helpers/workbench/to-system-note-view-kind";
import type {
  AgentMessage,
  AgentTranscriptRow,
  ToAgentMessagesFromTranscriptRowsInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A tool result is not a message of its own: it completes the card of the tool
// use it names, wherever that card sits in the list already folded.
/** Fold one transcript row into the messages folded so far. */
function applyTranscriptRow(
  messages: readonly AgentMessage[],
  agentSessionId: string,
  row: AgentTranscriptRow,
): readonly AgentMessage[] {
  const id = toAgentMessageId({ agentSessionId, ordinal: row.ordinal });

  switch (row.entry.kind) {
    case AgentTranscriptEntryKind.UserPrompt:
      return [
        ...messages,
        {
          kind: AgentMessageKind.UserPrompt,
          id,
          ordinal: row.ordinal,
          text: row.entry.text,
          isPending: false,
        },
      ];

    // A stored transcript is finished text by definition: the final row for the
    // ordinal overwrote the partial one, so nothing here is still streaming.
    case AgentTranscriptEntryKind.AssistantText:
      return [
        ...messages,
        {
          kind: AgentMessageKind.AgentText,
          id,
          ordinal: row.ordinal,
          markdown: row.entry.text,
          isStreaming: false,
        },
      ];

    case AgentTranscriptEntryKind.ToolUse:
      return [
        ...messages,
        {
          kind: AgentMessageKind.ToolUse,
          id,
          ordinal: row.ordinal,
          toolUseId: row.entry.toolUseId,
          toolKind: row.entry.toolKind,
          detail: row.entry.detail,
          status: ToolUseStatus.Running,
          output: null,
          durationMs: null,
        },
      ];

    case AgentTranscriptEntryKind.ToolResult: {
      const { toolUseId, isError, output, durationMs } = row.entry;
      return messages.map((message) =>
        message.kind === AgentMessageKind.ToolUse &&
        message.toolUseId === toolUseId
          ? {
              ...message,
              status: isError ? ToolUseStatus.Failed : ToolUseStatus.Succeeded,
              output,
              durationMs,
            }
          : message,
      );
    }

    case AgentTranscriptEntryKind.TurnResult: {
      const note = toOutcomeNote(row.entry.outcome, row.entry.errorKind);
      return note === null
        ? messages
        : [
            ...messages,
            {
              kind: AgentMessageKind.SystemNote,
              id,
              ordinal: row.ordinal,
              note,
            },
          ];
    }

    case AgentTranscriptEntryKind.SystemNote:
      return [
        ...messages,
        {
          kind: AgentMessageKind.SystemNote,
          id,
          ordinal: row.ordinal,
          note: { kind: toSystemNoteViewKind(row.entry.note) },
        },
      ];
  }
}

// Sorted before folding so the caller can hand over pages in whatever order
// they arrived, and a tool result on a later page still finds its tool use.
/** Fold a session's stored transcript rows into the messages the list renders. */
export function toAgentMessagesFromTranscriptRows({
  agentSessionId,
  rows,
}: ToAgentMessagesFromTranscriptRowsInput): AgentMessage[] {
  const oldestFirst = [...rows].sort((a, b) => a.ordinal - b.ordinal);
  return [
    ...oldestFirst.reduce<readonly AgentMessage[]>(
      (messages, row) => applyTranscriptRow(messages, agentSessionId, row),
      [],
    ),
  ];
}
