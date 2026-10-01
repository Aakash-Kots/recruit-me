import { SimulationExerciseType } from "@/lib/enums/simulations";
import type { SimulationExercise } from "@/lib/schemas";
import type { CandidateSimulationExercise } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Built field by field rather than by omitting keys, so a field added to the
// exercise later stays server-side until someone chooses to show it.
/** The part of an exercise a candidate may see: the case notes, the call length and who is calling. */
export function toCandidateSimulationExercise(
  exercise: SimulationExercise,
): CandidateSimulationExercise {
  switch (exercise.type) {
    case SimulationExerciseType.VoiceCall:
      return {
        id: exercise.id,
        title: exercise.title,
        maxCallMinutes: exercise.maxCallMinutes,
        candidateBrief: {
          role: exercise.candidateBrief.role,
          situation: exercise.candidateBrief.situation,
          policies: exercise.candidateBrief.policies,
          canOffer: [...exercise.candidateBrief.canOffer],
          cannotOffer: [...exercise.candidateBrief.cannotOffer],
        },
        callerName: exercise.persona.name,
        callerVoice: exercise.persona.voice,
      };
    default: {
      const unhandled: never = exercise.type;
      throw new Error(`Unhandled exercise type: ${String(unhandled)}`);
    }
  }
}
