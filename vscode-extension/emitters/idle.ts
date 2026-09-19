import { AssessmentSessionEventKind, IdleTransitionKind } from "@/lib/enums/workbench";
import type {
  IdleTransition,
  TimedSessionEventDraft,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The transition already carries the true crossing time, stamped at the moment
// the threshold was passed rather than the tick that noticed it, so the draft
// rides that instant, not now.
/** Map one idle-machine crossing to a timed idle-started/ended draft. */
export function toIdleDraft(
  transition: IdleTransition,
  worktreeId: string | null,
): TimedSessionEventDraft {
  const occurredAt = new Date(transition.at);

  if (transition.kind === IdleTransitionKind.Started) {
    return {
      draft: {
        kind: AssessmentSessionEventKind.IdleStarted,
        worktreeId,
        agentSessionId: null,
        payload: { thresholdMs: transition.thresholdMs },
      },
      occurredAt,
    };
  }

  return {
    draft: {
      kind: AssessmentSessionEventKind.IdleEnded,
      worktreeId,
      agentSessionId: null,
      payload: { idleMs: transition.idleMs },
    },
    occurredAt,
  };
}
