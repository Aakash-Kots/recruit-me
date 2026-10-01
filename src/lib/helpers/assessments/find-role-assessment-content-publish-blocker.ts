import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { AssessmentKind } from "@/lib/enums/assessments";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type { FindRoleAssessmentContentPublishBlockerInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A candidate must be able to take it before it goes out: a code assessment
// needs its brief written, a simulation every scenario gap closed.
/** Why a role assessment's content can't be made active yet, or null when it can. */
export function findRoleAssessmentContentPublishBlocker({
  kind,
  body,
  exercises,
  timeLimitMinutes,
}: FindRoleAssessmentContentPublishBlockerInput): string | null {
  switch (kind) {
    case AssessmentKind.Code:
      return body.trim() === ""
        ? "Write the brief before making it active"
        : null;
    case AssessmentKind.Simulation: {
      if (exercises === null || timeLimitMinutes === null) {
        return "Pick a scenario and a time limit before making it active";
      }
      const [firstGap] = exercises.flatMap((exercise) =>
        listSimulationExerciseGaps({ exercise, timeLimitMinutes }),
      );
      return firstGap === undefined
        ? null
        : SIMULATION_SCENARIO_GAP_MESSAGES[firstGap];
    }
    default: {
      const unhandled: never = kind;
      throw new Error(`Unhandled assessment kind: ${String(unhandled)}`);
    }
  }
}
