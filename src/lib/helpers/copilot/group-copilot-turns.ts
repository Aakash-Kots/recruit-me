import { COPILOT_TOOL_EFFECT } from "@/lib/constants/copilot";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolEffect,
  CopilotTurnFailure,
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
// the first prompt belong to no question and are dropped. One pass, since it runs
// on every streamed frame.
/** Group ordinal-sorted copilot rows into one view per question asked. */
export function groupCopilotTurns(
  messages: CopilotMessageView[],
): CopilotTurnView[] {
  const prompts = messages.flatMap((message, index) =>
    message.kind === CopilotMessagePayloadKind.User
      ? [{ user: message, index }]
      : [],
  );
  return prompts.map(({ user, index }, turnIndex) => {
    const answerRows = messages.slice(index + 1, prompts[turnIndex + 1]?.index);
    const tools = answerRows.filter(
      (row): row is CopilotToolMessageView =>
        row.kind === CopilotMessagePayloadKind.Tool,
    );
    const segments = answerRows.filter(
      (row): row is CopilotTextMessageView =>
        row.kind === CopilotMessagePayloadKind.Text,
    );
    const status = toTurnStatus([user, ...answerRows]);
    return {
      user,
      steps: tools.filter((row) => !isActionRow(row)),
      actions: tools.filter(isActionRow),
      segments,
      status,
      durationMs:
        status === CopilotMessageStatus.Completed
          ? (segments.at(-1)?.durationMs ?? null)
          : null,
      // A socket that closed before the server accepted the prompt fails the turn
      // with no answer row to carry a reason.
      failure:
        status === CopilotMessageStatus.Failed
          ? (segments.findLast((segment) => segment.failure !== null)
              ?.failure ?? CopilotTurnFailure.Errored)
          : null,
    };
  });
}
