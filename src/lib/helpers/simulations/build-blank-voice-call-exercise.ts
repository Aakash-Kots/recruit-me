import { SIMULATION_CALL_DEFAULT_MINUTES } from "@/lib/constants/simulations";
import {
  SimulationExerciseType,
  SimulationPersonaTemperament,
  SimulationPersonaVoice,
} from "@/lib/enums/simulations";
import type { VoiceCallExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** An empty voice call for a manager who starts without a template. */
export function buildBlankVoiceCallExercise(): VoiceCallExercise {
  return {
    type: SimulationExerciseType.VoiceCall,
    id: crypto.randomUUID(),
    title: "",
    maxCallMinutes: SIMULATION_CALL_DEFAULT_MINUTES,
    candidateBrief: {
      role: "",
      situation: "",
      policies: "",
      canOffer: [],
      cannotOffer: [],
    },
    persona: {
      name: "",
      background: "",
      temperament: SimulationPersonaTemperament.Frustrated,
      speakingStyle: "",
      voice: SimulationPersonaVoice.FirmFemale,
      openingLine: "",
      wants: "",
      hiddenFacts: [],
      calmsWhen: "",
      escalatesWhen: "",
      hangsUpWhen: "",
    },
    resolution: { acceptable: [], unacceptable: [] },
    mustDos: [],
  };
}
