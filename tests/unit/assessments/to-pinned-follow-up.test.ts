import { describe, expect, test } from "vitest";
import { toPinnedFollowUp } from "@/lib/helpers/assessments/to-pinned-follow-up";
import { followUpQuestionSnapshotSchema, type RoleAssessmentFollowUp } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FOLLOW_UP: RoleAssessmentFollowUp = {
  enabled: true,
  windowHours: 48,
  questions: [
    { prompt: "Walk us through your schema.", suggestedMinutes: 5 },
    { prompt: "What would you change with another day?", suggestedMinutes: 3 },
  ],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPinnedFollowUp", () => {
  test("pins nothing when the follow-up is off, even with questions kept", () => {
    expect(toPinnedFollowUp({ ...FOLLOW_UP, enabled: false })).toEqual({
      followUpQuestions: null,
      followUpWindowHours: null,
    });
  });

  test("pins nothing when the follow-up asks no questions", () => {
    expect(toPinnedFollowUp({ ...FOLLOW_UP, questions: [] })).toEqual({
      followUpQuestions: null,
      followUpWindowHours: null,
    });
  });

  test("pins the questions in order with the window", () => {
    const pinned = toPinnedFollowUp(FOLLOW_UP);

    expect(pinned.followUpWindowHours).toBe(48);
    expect(pinned.followUpQuestions?.map(({ prompt, suggestedMinutes }) => ({
      prompt,
      suggestedMinutes,
    }))).toEqual(FOLLOW_UP.questions);
  });

  test("mints a distinct id per question that the snapshot schema accepts", () => {
    const { followUpQuestions } = toPinnedFollowUp(FOLLOW_UP);
    const ids = followUpQuestions?.map((question) => question.id) ?? [];

    expect(followUpQuestionSnapshotSchema.safeParse(followUpQuestions).success).toBe(true);
    expect(new Set(ids).size).toBe(FOLLOW_UP.questions.length);
  });
});
