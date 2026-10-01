import { addMinutes, addSeconds, max, min } from "date-fns";
import { SimulationCallEndReason } from "@/lib/enums/simulations";
import {
  SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS,
  SIMULATION_CALL_WRAP_UP_LEAD_SECONDS,
} from "../../constants/simulations";
import type {
  PlanSimulationCallClockInput,
  SimulationCallClock,
  SimulationSilenceNudgeInput,
} from "../../types/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A tie goes to the deadline: the assessment collecting is the stronger fact.
// The wrap-up never lands before the call starts, so a short call still gets it.
/** Work out when a call must stop, which limit stops it, and when to warn the persona. */
export function planSimulationCallClock({
  startedAt,
  maxCallMinutes,
  dueAt,
}: PlanSimulationCallClockInput): SimulationCallClock {
  const capEndsAt = addMinutes(startedAt, maxCallMinutes);
  const isDeadlineFirst = dueAt !== null && dueAt <= capEndsAt;
  const callCapEndsAt = isDeadlineFirst ? dueAt : capEndsAt;
  return {
    callCapEndsAt,
    capReason: isDeadlineFirst
      ? SimulationCallEndReason.TimeExpired
      : SimulationCallEndReason.CallCapReached,
    wrapUpAt: min([
      callCapEndsAt,
      max([
        startedAt,
        addSeconds(callCapEndsAt, -SIMULATION_CALL_WRAP_UP_LEAD_SECONDS),
      ]),
    ]),
  };
}

// Measured from the later of the candidate's last words and the last nudge, so a
// candidate who stays silent is nudged once per window, never on every check.
/** Whether the candidate has been silent long enough to tell the persona. */
export function isSimulationSilenceNudgeDue({
  nowMs,
  lastActivityMs,
  lastNudgeMs,
  isPersonaSpeaking,
}: SimulationSilenceNudgeInput): boolean {
  if (isPersonaSpeaking) return false;
  const quietSinceMs = Math.max(lastActivityMs, lastNudgeMs ?? 0);
  return (
    nowMs - quietSinceMs >= SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS * 1000
  );
}
