import { describe, expect, test } from "vitest";
import { SIMULATION_MIN_READING_MINUTES } from "@/lib/constants/simulations";
import { AssessmentKind } from "@/lib/enums/assessments";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import { COMPLETE_VOICE_CALL_EXERCISE } from "../roles/_build-role-assessment-row";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIME_LIMIT_MINUTES = 45;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findRoleAssessmentContentPublishBlocker", () => {
  test.each(["", "   \n"])(
    "holds back a coding task whose brief is blank (%j)",
    (body) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Code,
          body,
          exercises: null,
          timeLimitMinutes: null,
        }),
      ).toBe("Write the brief before making it active");
    },
  );

  test("lets a coding task with a written brief go out", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Code,
        body: "## Task\nBuild a rate limiter.",
        exercises: null,
        timeLimitMinutes: null,
      }),
    ).toBeNull();
  });

  test.each([
    { exercises: null, timeLimitMinutes: TIME_LIMIT_MINUTES },
    { exercises: [COMPLETE_VOICE_CALL_EXERCISE], timeLimitMinutes: null },
  ])(
    "holds back a simulation missing its scenario or time limit",
    ({ exercises, timeLimitMinutes }) => {
      expect(
        findRoleAssessmentContentPublishBlocker({
          kind: AssessmentKind.Simulation,
          body: "",
          exercises,
          timeLimitMinutes,
        }),
      ).toBe("Pick a scenario and a time limit before making it active");
    },
  );

  test("names the first gap left in a simulation's scenario", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Simulation,
        body: "",
        exercises: [
          {
            ...COMPLETE_VOICE_CALL_EXERCISE,
            persona: { ...COMPLETE_VOICE_CALL_EXERCISE.persona, name: " " },
            maxCallMinutes: TIME_LIMIT_MINUTES,
          },
        ],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).toBe("Name the caller");
  });

  test("lets a complete simulation go out", () => {
    expect(
      findRoleAssessmentContentPublishBlocker({
        kind: AssessmentKind.Simulation,
        body: "",
        exercises: [
          {
            ...COMPLETE_VOICE_CALL_EXERCISE,
            maxCallMinutes: TIME_LIMIT_MINUTES - SIMULATION_MIN_READING_MINUTES,
          },
        ],
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      }),
    ).toBeNull();
  });
});
