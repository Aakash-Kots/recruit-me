import { addMinutes } from "date-fns";
import { describe, expect, test } from "vitest";
import { FollowUpQuestionState } from "@/lib/enums/assessment-follow-ups";
import { buildFollowUpChapters } from "@/lib/helpers/assessment-follow-ups/build-follow-up-chapters";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-28T10:00:00.000Z");

const QUESTIONS = [
  { id: "q1", prompt: "Walk us through the cache.", suggestedMinutes: 5 },
  { id: "q2", prompt: "Why this schema?", suggestedMinutes: 5 },
  { id: "q3", prompt: "What would you change?", suggestedMinutes: 3 },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildFollowUpChapters", () => {
  test("times every reached question from its marker, in snapshot order", () => {
    const chapters = buildFollowUpChapters({
      questions: QUESTIONS,
      markers: [
        {
          questionId: "q2",
          startedAt: addMinutes(STARTED_AT, 4),
          endedAt: addMinutes(STARTED_AT, 10),
        },
        {
          questionId: "q1",
          startedAt: STARTED_AT,
          endedAt: addMinutes(STARTED_AT, 4),
        },
        {
          questionId: "q3",
          startedAt: addMinutes(STARTED_AT, 10),
          endedAt: addMinutes(STARTED_AT, 12),
        },
      ],
      closedAt: addMinutes(STARTED_AT, 12),
    });

    expect(chapters.map((chapter) => chapter.questionId)).toEqual([
      "q1",
      "q2",
      "q3",
    ]);
    expect(chapters[1]).toEqual({
      state: FollowUpQuestionState.Reached,
      questionId: "q2",
      position: 2,
      prompt: "Why this schema?",
      suggestedMinutes: 5,
      startedAt: addMinutes(STARTED_AT, 4),
      endedAt: addMinutes(STARTED_AT, 10),
      durationMs: 6 * 60_000,
    });
  });

  test("keeps unreached questions with their prompts and no timing", () => {
    const chapters = buildFollowUpChapters({
      questions: QUESTIONS,
      markers: [
        {
          questionId: "q1",
          startedAt: STARTED_AT,
          endedAt: addMinutes(STARTED_AT, 4),
        },
      ],
      closedAt: addMinutes(STARTED_AT, 4),
    });

    expect(chapters[2]).toEqual({
      state: FollowUpQuestionState.Upcoming,
      questionId: "q3",
      position: 3,
      prompt: "What would you change?",
      suggestedMinutes: 3,
    });
  });

  test("ends a marker left open by expiry where the follow-up closed", () => {
    const closedAt = addMinutes(STARTED_AT, 26);
    const [first] = buildFollowUpChapters({
      questions: QUESTIONS,
      markers: [{ questionId: "q1", startedAt: STARTED_AT, endedAt: null }],
      closedAt,
    });

    expect(first).toMatchObject({
      state: FollowUpQuestionState.Reached,
      endedAt: closedAt,
      durationMs: 26 * 60_000,
    });
  });

  test("never ends an open marker before it started", () => {
    const [first] = buildFollowUpChapters({
      questions: QUESTIONS,
      markers: [{ questionId: "q1", startedAt: STARTED_AT, endedAt: null }],
      closedAt: addMinutes(STARTED_AT, -1),
    });

    expect(first).toMatchObject({ endedAt: STARTED_AT, durationMs: 0 });
  });
});
