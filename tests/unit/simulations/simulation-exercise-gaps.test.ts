import { describe, expect, test } from "vitest";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import {
  SimulationReadinessCheck,
  SimulationScenarioGap,
} from "@/lib/enums/simulations";
import { SimulationScenarioIncompleteError } from "@/lib/errors/simulations";
import { assertSimulationExercisesIssuable } from "@/lib/helpers/simulations/assert-simulation-exercises-issuable";
import { assessSimulationReadiness } from "@/lib/helpers/simulations/assess-simulation-readiness";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type { VoiceCallExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIME_LIMIT_MINUTES = 20;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function templateExercise(): VoiceCallExercise {
  const [template] = SIMULATION_SCENARIO_TEMPLATES;
  if (!template) throw new Error("No simulation templates are defined");
  return template.exercise;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listSimulationExerciseGaps", () => {
  test.each(SIMULATION_SCENARIO_TEMPLATES)(
    "finds nothing missing in the $key template",
    ({ exercise }) => {
      expect(
        listSimulationExerciseGaps({
          exercise,
          timeLimitMinutes: TIME_LIMIT_MINUTES,
        }),
      ).toEqual([]);
    },
  );

  test("names the title, caller and resolution of a blank exercise", () => {
    expect(
      listSimulationExerciseGaps({
        exercise: buildBlankVoiceCallExercise(),
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).toEqual([
      SimulationScenarioGap.Title,
      SimulationScenarioGap.CallerName,
      SimulationScenarioGap.AcceptableResolution,
    ]);
  });

  test("treats whitespace-only text as missing", () => {
    const exercise = templateExercise();
    expect(
      listSimulationExerciseGaps({
        exercise: {
          ...exercise,
          title: "   ",
          resolution: { ...exercise.resolution, acceptable: [" "] },
        },
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).toEqual([
      SimulationScenarioGap.Title,
      SimulationScenarioGap.AcceptableResolution,
    ]);
  });

  test("flags a call that leaves less than the reading minutes", () => {
    const exercise = { ...templateExercise(), maxCallMinutes: 8 };
    expect(
      listSimulationExerciseGaps({ exercise, timeLimitMinutes: 11 }),
    ).toEqual([]);
    expect(
      listSimulationExerciseGaps({ exercise, timeLimitMinutes: 10 }),
    ).toEqual([SimulationScenarioGap.CallTooLong]);
  });
});

describe("assertSimulationExercisesIssuable", () => {
  test("passes a complete template", () => {
    expect(() =>
      assertSimulationExercisesIssuable({
        exercises: [templateExercise()],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).not.toThrow();
  });

  test("throws naming the first gap", () => {
    expect(() =>
      assertSimulationExercisesIssuable({
        exercises: [buildBlankVoiceCallExercise()],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).toThrow(SimulationScenarioIncompleteError);
  });
});

describe("assessSimulationReadiness", () => {
  test("marks every check met on a template", () => {
    const items = assessSimulationReadiness({
      exercise: templateExercise(),
      timeLimitMinutes: TIME_LIMIT_MINUTES,
      isTestedSinceEdit: true,
    });
    expect(items.map((item) => item.check)).toEqual(
      Object.values(SimulationReadinessCheck),
    );
    expect(items.every((item) => item.isMet)).toBe(true);
  });

  test("marks only the reading time met on a blank exercise", () => {
    const unmet = assessSimulationReadiness({
      exercise: buildBlankVoiceCallExercise(),
      timeLimitMinutes: TIME_LIMIT_MINUTES,
      isTestedSinceEdit: false,
    })
      .filter((item) => !item.isMet)
      .map((item) => item.check);
    expect(unmet).toEqual(
      Object.values(SimulationReadinessCheck).filter(
        (check) => check !== SimulationReadinessCheck.ReadingTime,
      ),
    );
  });

  test("marks the Test call item from whether the scenario was tested since its last edit", () => {
    const testedItem = (isTestedSinceEdit: boolean) =>
      assessSimulationReadiness({
        exercise: templateExercise(),
        timeLimitMinutes: TIME_LIMIT_MINUTES,
        isTestedSinceEdit,
      }).find(
        (item) => item.check === SimulationReadinessCheck.TestedSinceEdit,
      );
    expect(testedItem(true)?.isMet).toBe(true);
    expect(testedItem(false)?.isMet).toBe(false);
  });
});
