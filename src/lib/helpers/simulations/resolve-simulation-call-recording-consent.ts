import {
  SIMULATION_CALL_RECORDING_CONSENT_VERSION,
  SIMULATION_CALL_RECORDING_CONSENTS,
} from "@/lib/constants/simulations";
import type { SimulationCallRecordingConsent } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Read against the simulation's own versions: the recording consent column is
// shared with the coding task's screen recording consent.
/** The call recording consent for a version, or the current one when unset or unknown. */
export function resolveSimulationCallRecordingConsent(
  version: number | null,
): SimulationCallRecordingConsent {
  const match =
    SIMULATION_CALL_RECORDING_CONSENTS.find(
      (entry) => entry.version === version,
    ) ??
    SIMULATION_CALL_RECORDING_CONSENTS.find(
      (entry) => entry.version === SIMULATION_CALL_RECORDING_CONSENT_VERSION,
    );
  // The current version is always present in the array, so this is unreachable in
  // practice; the throw keeps the return type non-nullable.
  if (!match) throw new Error("No current call recording consent is defined");
  return match;
}
