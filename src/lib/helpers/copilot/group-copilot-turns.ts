import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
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
    const steps = answerRows.filter(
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
        steps,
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
