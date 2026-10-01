import {
  SIMULATION_DISCLOSURE_VERSION,
  SIMULATION_DISCLOSURES,
} from "@/lib/constants/simulations";
import type { SimulationDisclosure } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The stored number is read against the simulation's own versions, never the
// coding task's, since the two share the disclosure column.
/** The simulation disclosure for a version, or the current one when unset or unknown. */
export function resolveSimulationDisclosure(
  version: number | null,
): SimulationDisclosure {
  const match =
    SIMULATION_DISCLOSURES.find((entry) => entry.version === version) ??
    SIMULATION_DISCLOSURES.find(
      (entry) => entry.version === SIMULATION_DISCLOSURE_VERSION,
    );
  // The current version is always present in the array, so this is unreachable in
  // practice; the throw keeps the return type non-nullable.
  if (!match) throw new Error("No current simulation disclosure is defined");
  return match;
}
