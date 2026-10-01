import { SIMULATION_MIN_READING_MINUTES } from "@/lib/constants/simulations";
import {
  SimulationExerciseType,
  SimulationScenarioGap,
} from "@/lib/enums/simulations";
import type { SimulationExerciseTimingInput } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** What one exercise is still missing before a candidate can take it; empty when it is ready. */
export function listSimulationExerciseGaps({
  exercise,
  timeLimitMinutes,
}: SimulationExerciseTimingInput): SimulationScenarioGap[] {
  switch (exercise.type) {
    case SimulationExerciseType.VoiceCall: {
      const hasAcceptableResolution = exercise.resolution.acceptable.some(
        (entry) => entry.trim() !== "",
      );
      return [
        ...(exercise.title.trim() === "" ? [SimulationScenarioGap.Title] : []),
        ...(exercise.persona.name.trim() === ""
          ? [SimulationScenarioGap.CallerName]
          : []),
        ...(hasAcceptableResolution
          ? []
          : [SimulationScenarioGap.AcceptableResolution]),
        ...(exercise.maxCallMinutes >
        timeLimitMinutes - SIMULATION_MIN_READING_MINUTES
          ? [SimulationScenarioGap.CallTooLong]
          : []),
      ];
    }
    default: {
      const unhandled: never = exercise.type;
      throw new Error(`Unhandled exercise type: ${String(unhandled)}`);
    }
  }
}
