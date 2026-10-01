import { SIMULATION_READINESS_LABELS } from "@/lib/constants/simulations";
import {
  SimulationExerciseType,
  SimulationReadinessCheck,
  SimulationScenarioGap,
} from "@/lib/enums/simulations";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type {
  AssessSimulationReadinessInput,
  SimulationReadinessItem,
} from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The gap items are the ones publishing refuses on; the rest are advisory, as
// they are for a brief.
/** Which of the things a good voice call scenario has this one already has. */
export function assessSimulationReadiness({
  exercise,
  timeLimitMinutes,
  isTestedSinceEdit,
}: AssessSimulationReadinessInput): SimulationReadinessItem[] {
  switch (exercise.type) {
    case SimulationExerciseType.VoiceCall: {
      const gaps = listSimulationExerciseGaps({ exercise, timeLimitMinutes });
      const hasText = (entries: readonly string[]): boolean =>
        entries.some((entry) => entry.trim() !== "");

      const isMet: Record<SimulationReadinessCheck, boolean> = {
        [SimulationReadinessCheck.Title]: !gaps.includes(
          SimulationScenarioGap.Title,
        ),
        [SimulationReadinessCheck.CaseNotes]:
          exercise.candidateBrief.policies.trim() !== "" &&
          hasText(exercise.candidateBrief.canOffer),
        [SimulationReadinessCheck.CallerName]: !gaps.includes(
          SimulationScenarioGap.CallerName,
        ),
        [SimulationReadinessCheck.HiddenFact]: hasText(
          exercise.persona.hiddenFacts.map((hiddenFact) => hiddenFact.fact),
        ),
        [SimulationReadinessCheck.AcceptableResolution]: !gaps.includes(
          SimulationScenarioGap.AcceptableResolution,
        ),
        [SimulationReadinessCheck.MustDo]: hasText(
          exercise.mustDos.map((mustDo) => mustDo.text),
        ),
        [SimulationReadinessCheck.ReadingTime]: !gaps.includes(
          SimulationScenarioGap.CallTooLong,
        ),
        [SimulationReadinessCheck.TestedSinceEdit]: isTestedSinceEdit,
      };

      return Object.values(SimulationReadinessCheck).map((check) => ({
        check,
        label: SIMULATION_READINESS_LABELS[check],
        isMet: isMet[check],
      }));
    }
    default: {
      const unhandled: never = exercise.type;
      throw new Error(`Unhandled exercise type: ${String(unhandled)}`);
    }
  }
}
