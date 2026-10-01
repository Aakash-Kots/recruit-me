import { describe, expect, test } from "vitest";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PRIVATE_KEYS = [
  "persona",
  "hiddenFacts",
  "resolution",
  "mustDos",
  "openingLine",
  "wants",
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCandidateSimulationExercise", () => {
  test.each(SIMULATION_SCENARIO_TEMPLATES)(
    "keeps the $key template's caller internals server-side",
    ({ exercise }) => {
      const projection = toCandidateSimulationExercise(exercise);
      const serialized = JSON.stringify(projection);
      for (const key of PRIVATE_KEYS) {
        expect(serialized).not.toContain(`"${key}"`);
      }
      for (const hiddenFact of exercise.persona.hiddenFacts) {
        expect(serialized).not.toContain(hiddenFact.fact);
      }
      expect(projection).toEqual({
        id: exercise.id,
        title: exercise.title,
        maxCallMinutes: exercise.maxCallMinutes,
        candidateBrief: exercise.candidateBrief,
        callerName: exercise.persona.name,
        callerVoice: exercise.persona.voice,
      });
    },
  );
});
