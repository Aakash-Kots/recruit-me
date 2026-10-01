import type { VoiceCallExercise } from "@/lib/schemas";
import type { SimulationScenarioTemplate } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Fresh ids keep two assessments started from one template from sharing the
// keys their hidden facts and must-dos are cited by.
/** A template's exercise as a new draft, with every id minted fresh. */
export function buildExerciseFromTemplate(
  template: SimulationScenarioTemplate,
): VoiceCallExercise {
  const { exercise } = template;
  return {
    ...exercise,
    id: crypto.randomUUID(),
    candidateBrief: {
      ...exercise.candidateBrief,
      canOffer: [...exercise.candidateBrief.canOffer],
      cannotOffer: [...exercise.candidateBrief.cannotOffer],
    },
    persona: {
      ...exercise.persona,
      hiddenFacts: exercise.persona.hiddenFacts.map((hiddenFact) => ({
        ...hiddenFact,
        id: crypto.randomUUID(),
      })),
    },
    resolution: {
      acceptable: [...exercise.resolution.acceptable],
      unacceptable: [...exercise.resolution.unacceptable],
    },
    mustDos: exercise.mustDos.map((mustDo) => ({
      ...mustDo,
      id: crypto.randomUUID(),
    })),
  };
}
