import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { SimulationScenarioIncompleteError } from "@/lib/errors/simulations";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type { AssertSimulationExercisesIssuableInput } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Throw, naming the first gap, when any exercise is missing something a candidate needs. */
export function assertSimulationExercisesIssuable({
  exercises,
  timeLimitMinutes,
}: AssertSimulationExercisesIssuableInput): void {
  const [firstGap] = exercises.flatMap((exercise) =>
    listSimulationExerciseGaps({ exercise, timeLimitMinutes }),
  );
  if (firstGap !== undefined) {
    throw new SimulationScenarioIncompleteError(
      SIMULATION_SCENARIO_GAP_MESSAGES[firstGap],
    );
  }
}
