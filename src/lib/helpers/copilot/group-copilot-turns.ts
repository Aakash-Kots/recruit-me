import { COPILOT_TOOL_EFFECT } from "@/lib/constants/copilot";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolEffect,
} from "@/lib/enums/copilot";
import type {
  CopilotMessageView,
  CopilotTextMessageView,
  CopilotToolMessageView,
  CopilotTurnView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A turn's overall status: any failed row fails it, any live row keeps it streaming. */
function toTurnStatus(rows: CopilotMessageView[]): CopilotMessageStatus {
  if (rows.some((row) => row.status === CopilotMessageStatus.Failed)) {
    return CopilotMessageStatus.Failed;
  }
  if (rows.some((row) => row.status === CopilotMessageStatus.Streaming)) {
    return CopilotMessageStatus.Streaming;
  }
  return CopilotMessageStatus.Completed;
}

// A proposal the preflight refused stored no action, so it stays a step and its
// error reads in the steps list like any other failed call.
/** Whether a tool row renders as an action card rather than a step. */
function isActionRow(row: CopilotToolMessageView): boolean {
  return (
    COPILOT_TOOL_EFFECT[row.name] === CopilotToolEffect.Propose &&
    row.action !== null
  );
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// A turn is a user row and every row after it up to the next user row; rows before
// the first prompt belong to no question and are dropped.
/** Group ordinal-sorted copilot rows into one view per question asked. */
export function groupCopilotTurns(
  messages: CopilotMessageView[],
): CopilotTurnView[] {
  return messages.flatMap<CopilotTurnView>((message, index) => {
    if (message.kind !== CopilotMessagePayloadKind.User) return [];
    const nextPromptIndex = messages.findIndex(
      (later, laterIndex) =>
        laterIndex > index && later.kind === CopilotMessagePayloadKind.User,
    );
    const answerRows = messages.slice(
      index + 1,
      nextPromptIndex === -1 ? undefined : nextPromptIndex,
    );
    const tools = answerRows.filter(
      (row): row is CopilotToolMessageView =>
        row.kind === CopilotMessagePayloadKind.Tool,
    );
    const segments = answerRows.filter(
      (row): row is CopilotTextMessageView =>
        row.kind === CopilotMessagePayloadKind.Text,
    );
    const status = toTurnStatus([message, ...answerRows]);
    return [
      {
        user: message,
        steps: tools.filter((row) => !isActionRow(row)),
        actions: tools.filter(isActionRow),
        segments,
        status,
        durationMs:
          status === CopilotMessageStatus.Completed
            ? (segments.at(-1)?.durationMs ?? null)
            : null,
      },
    ];
  });
}
