import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import { AssessmentFormat } from "@/lib/enums/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const QUESTIONS = [
  { prompt: "Walk us through your schema.", suggestedMinutes: 5 },
  { prompt: "What would you cut?", suggestedMinutes: 2 },
];

const WITH_FOLLOW_UP: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  followUp: { enabled: true, windowHours: 72, questions: QUESTIONS },
};

const TIMED: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  format: AssessmentFormat.Timed,
  expectedHours: 2,
  timeLimitMinutes: 90,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeRoleAssessmentChanges follow-up", () => {
  test("reads matching settings as no change", () => {
    expect(
      describeRoleAssessmentChanges({ from: WITH_FOLLOW_UP, to: WITH_FOLLOW_UP }),
    ).toEqual([]);
  });

  test("names the questions and window in one clause when adding a follow-up", () => {
    expect(
      describeRoleAssessmentChanges({
        from: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        to: WITH_FOLLOW_UP,
      }),
    ).toEqual(["add a recorded follow-up of 2 questions within 3 days of submitting"]);
  });

  test("drops a follow-up that is turned off", () => {
    expect(
      describeRoleAssessmentChanges({
        from: WITH_FOLLOW_UP,
        to: { ...WITH_FOLLOW_UP, followUp: { ...WITH_FOLLOW_UP.followUp, enabled: false } },
      }),
    ).toEqual(["drop the recorded follow-up"]);
  });

  test("names a new window", () => {
    expect(
      describeRoleAssessmentChanges({
        from: WITH_FOLLOW_UP,
        to: { ...WITH_FOLLOW_UP, followUp: { ...WITH_FOLLOW_UP.followUp, windowHours: 36 } },
      }),
    ).toEqual(["allow 36 hours for the follow-up"]);
  });

  test("names rewritten questions, including a reorder", () => {
    expect(
      describeRoleAssessmentChanges({
        from: WITH_FOLLOW_UP,
        to: {
          ...WITH_FOLLOW_UP,
          followUp: { ...WITH_FOLLOW_UP.followUp, questions: [...QUESTIONS].reverse() },
        },
      }),
    ).toEqual(["rewrite the follow-up questions"]);
  });
});

describe("describeRoleAssessmentChanges recording", () => {
  test("names recording turned off", () => {
    expect(
      describeRoleAssessmentChanges({
        from: TIMED,
        to: { ...TIMED, screenRecordingRequired: false },
      }),
    ).toEqual(["stop recording the candidate's screen"]);
  });

  test("names recording turned on", () => {
    expect(
      describeRoleAssessmentChanges({
        from: { ...TIMED, screenRecordingRequired: false },
        to: TIMED,
      }),
    ).toEqual(["record the candidate's screen and mic"]);
  });

  test("ignores the flag on a take-home, which never records", () => {
    expect(
      describeRoleAssessmentChanges({
        from: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        to: { ...ROLE_ASSESSMENT_DEFAULT_SETTINGS, screenRecordingRequired: false },
      }),
    ).toEqual([]);
  });
});
