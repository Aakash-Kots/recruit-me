import { CallStatus } from "@/lib/enums/calls";
import type { CallView } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsCallAwaitingOutcomeInput = {
  call: CallView;
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_MINUTE = 60_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Measured from the end of the call rather than its start, so a call that is
// still going is not flagged while the people on it are talking.
/** Whether a call is still scheduled although its end time has already passed. */
export function isCallAwaitingOutcome({
  call,
  now,
}: IsCallAwaitingOutcomeInput): boolean {
  const endsAt =
    call.scheduledAt.getTime() + call.durationMinutes * MILLISECONDS_PER_MINUTE;

  return call.status === CallStatus.Scheduled && endsAt < now.getTime();
}
