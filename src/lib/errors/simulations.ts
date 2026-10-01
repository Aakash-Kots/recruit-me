import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// Drafts save half-written, so this is checked at issue; publishing refuses on
// the same gaps through the role assessment's publish blocker.
/** A simulation's scenario is missing something a candidate needs. */
export class SimulationScenarioIncompleteError extends AppError {
  constructor(message = "Finish the scenario before it goes to candidates") {
    super("SIMULATION_SCENARIO_INCOMPLETE", message);
  }
}
