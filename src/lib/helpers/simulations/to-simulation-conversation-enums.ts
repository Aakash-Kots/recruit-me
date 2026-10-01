import {
  SimulationCallEndReason,
  SimulationSpeaker,
} from "@/lib/enums/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored turn speaker back as the enum, defaulting to the persona. */
export function toSimulationSpeaker(value: string): SimulationSpeaker {
  return (
    Object.values(SimulationSpeaker).find((entry) => entry === value) ??
    SimulationSpeaker.Persona
  );
}

/** Read a stored end reason back as the enum, defaulting to a lost connection. */
export function toSimulationCallEndReason(
  value: string | null,
): SimulationCallEndReason {
  return (
    Object.values(SimulationCallEndReason).find((entry) => entry === value) ??
    SimulationCallEndReason.ConnectionLost
  );
}
