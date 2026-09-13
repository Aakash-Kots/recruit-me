import {
  AgentSystemNoteViewKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
} from "@/lib/enums/workbench";
import type { AgentSystemNoteView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A completed turn leaves no note: the transcript already shows what it did.
/** The system note a turn's outcome renders as, or null for a clean finish. */
export function toOutcomeNote(
  outcome: AgentTurnOutcome,
  errorKind: AgentTurnErrorKind | null,
): AgentSystemNoteView | null {
  switch (outcome) {
    case AgentTurnOutcome.Completed:
      return null;
    case AgentTurnOutcome.Interrupted:
      return { kind: AgentSystemNoteViewKind.TurnInterrupted };
    case AgentTurnOutcome.Failed:
      return {
        kind: AgentSystemNoteViewKind.TurnFailed,
        errorKind: errorKind ?? AgentTurnErrorKind.Unknown,
      };
  }
}
