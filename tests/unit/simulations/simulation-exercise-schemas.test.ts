import { describe, expect, test } from "vitest";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import { buildExerciseFromTemplate } from "@/lib/helpers/simulations/build-exercise-from-template";
import { simulationExercisesSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("simulationExercisesSchema", () => {
  test.each(SIMULATION_SCENARIO_TEMPLATES)(
    "parses the $key template",
    ({ exercise }) => {
      expect(simulationExercisesSchema.safeParse([exercise]).success).toBe(
        true,
      );
    },
  );

  test("parses a blank draft so it can autosave", () => {
    expect(
      simulationExercisesSchema.safeParse([buildBlankVoiceCallExercise()])
        .success,
    ).toBe(true);
  });

  test("holds exactly one exercise", () => {
    const exercise = buildBlankVoiceCallExercise();
    expect(simulationExercisesSchema.safeParse([]).success).toBe(false);
    expect(
      simulationExercisesSchema.safeParse([exercise, exercise]).success,
    ).toBe(false);
  });

  test("refuses a call outside the length bounds", () => {
    const exercise = buildBlankVoiceCallExercise();
    expect(
      simulationExercisesSchema.safeParse([{ ...exercise, maxCallMinutes: 2 }])
        .success,
    ).toBe(false);
    expect(
      simulationExercisesSchema.safeParse([{ ...exercise, maxCallMinutes: 16 }])
        .success,
    ).toBe(false);
  });
});

describe("buildExerciseFromTemplate", () => {
  test("mints fresh ids for the exercise, hidden facts and must-dos", () => {
    const [template] = SIMULATION_SCENARIO_TEMPLATES;
    if (!template) throw new Error("No simulation templates are defined");
    const draft = buildExerciseFromTemplate(template);
    const templateIds = new Set([
      template.exercise.id,
      ...template.exercise.persona.hiddenFacts.map((fact) => fact.id),
      ...template.exercise.mustDos.map((mustDo) => mustDo.id),
    ]);
    const draftIds = [
      draft.id,
      ...draft.persona.hiddenFacts.map((fact) => fact.id),
      ...draft.mustDos.map((mustDo) => mustDo.id),
    ];
    expect(draftIds.some((id) => templateIds.has(id))).toBe(false);
    expect(draft.title).toBe(template.exercise.title);
  });
});
