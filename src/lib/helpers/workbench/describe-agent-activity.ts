import {
  AgentMessageKind,
  AgentSessionStatus,
  ToolUseStatus,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import type { ToolUseDetail } from "@/lib/schemas";
import type { AgentMessage, AgentSessionChatView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const THINKING_COPY = "Thinking…";
const WRITING_COPY = "Writing…";
const STOPPING_COPY = "Stopping…";
const USING_TOOL_COPY = "Using a tool…";

// Long enough for a path or a short command, short enough that the line never
// wraps and pushes the composer down mid-turn.
const ACTIVITY_DETAIL_MAX_CHARS = 60;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function shorten(text: string): string {
  const firstLine = text.split("\n")[0]?.trim() ?? "";

  return firstLine.length <= ACTIVITY_DETAIL_MAX_CHARS
    ? firstLine
    : `${firstLine.slice(0, ACTIVITY_DETAIL_MAX_CHARS).trimEnd()}…`;
}

function describeToolUse(detail: ToolUseDetail): string {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return `Editing ${shorten(detail.path)}…`;
    case WorkbenchToolKind.FileWrite:
      return `Writing ${shorten(detail.path)}…`;
    case WorkbenchToolKind.FileRead:
      return `Reading ${shorten(detail.path)}…`;
    case WorkbenchToolKind.Bash:
      return `Running ${shorten(detail.description ?? detail.command)}…`;
    case WorkbenchToolKind.Search:
      return `Searching for ${shorten(detail.pattern)}…`;
    case WorkbenchToolKind.Other:
      return USING_TOOL_COPY;
  }
}

// The newest message is what the sentence is about, so the search runs backwards
// and stops at the first message that says anything about the turn's progress.
function describeNewestMessage(
  messages: readonly AgentMessage[],
): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message === undefined) continue;

    if (
      message.kind === AgentMessageKind.ToolUse &&
      message.status === ToolUseStatus.Running
    ) {
      return describeToolUse(message.detail);
    }
    if (message.kind === AgentMessageKind.AgentText && message.isStreaming) {
      return WRITING_COPY;
    }
  }

  return null;
}

// One sentence in the candidate's own words rather than a spinner: the agent is
// slow enough that "something is happening" is not an answer.
/** What the status line says a session is doing, or null while nothing is open. */
export function describeAgentActivity(
  session: AgentSessionChatView,
): string | null {
  if (session.isInterrupting) return STOPPING_COPY;
  if (session.status !== AgentSessionStatus.Running) return null;

  const { queuePosition } = session;
  if (queuePosition !== null && queuePosition > 0) {
    const turns = queuePosition === 1 ? "turn" : "turns";

    return `Waiting for a free slot — ${queuePosition} ${turns} ahead`;
  }

  return describeNewestMessage(session.messages) ?? THINKING_COPY;
}
