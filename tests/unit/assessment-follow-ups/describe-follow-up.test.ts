import { addHours, addMinutes } from "date-fns";
import { describe, expect, test } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentAnswerCardVariant } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { buildFollowUpChapters } from "@/lib/helpers/assessment-follow-ups/build-follow-up-chapters";
import { describeFollowUp } from "@/lib/helpers/assessment-follow-ups/describe-follow-up";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-28T10:00:00.000Z");

const QUESTIONS = [
  { id: "q1", prompt: "Walk us through the cache.", suggestedMinutes: 5 },
  { id: "q2", prompt: "Why this schema?", suggestedMinutes: 5 },
];

const PINNED = { questionCount: 2, totalSuggestedMinutes: 10, windowHours: 48 };

const BASE: AssessmentFollowUpSummary = {
  status: AssessmentFollowUpStatus.Pending,
  dueAt: addHours(STARTED_AT, 24),
  expiresAt: addHours(STARTED_AT, 24),
  consentedAt: null,
  startedAt: null,
  completedAt: null,
  questionCount: 2,
  totalSuggestedMinutes: 10,
};

// Q1 is answered and Q2 left open, as the expiry path leaves it.
const PARTIAL_CHAPTERS = buildFollowUpChapters({
  questions: QUESTIONS,
  markers: [
    {
      questionId: "q1",
      startedAt: STARTED_AT,
      endedAt: addMinutes(STARTED_AT, 6),
    },
    { questionId: "q2", startedAt: addMinutes(STARTED_AT, 6), endedAt: null },
  ],
  closedAt: addMinutes(STARTED_AT, 20),
});

const SHARED_INPUT = {
  pinnedFollowUp: PINNED,
  displayTimeZone: "UTC",
  now: addHours(STARTED_AT, 30),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeFollowUp", () => {
  test("promises the pinned follow-up before submission opens it", () => {
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      followUp: null,
      chapters: [],
    });

    expect(reading).toEqual({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "After submission" },
      note: "Opens when they submit: 2 questions, about 10 min.",
    });
  });

  test("waits on the candidate while an unstarted follow-up is pending", () => {
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      followUp: BASE,
      chapters: [],
    });

    expect(reading.variant).toBe(AssessmentAnswerCardVariant.Pending);
    expect(reading.pill.label).toBe("Awaiting candidate");
  });

  test("reads as not recorded when the window closed before a start", () => {
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      followUp: { ...BASE, status: AssessmentFollowUpStatus.Expired },
      chapters: [],
    });

    expect(reading.variant).toBe(AssessmentAnswerCardVariant.Pending);
    expect(reading.pill.label).toBe("Not recorded");
  });

  test("measures a completed take to its completion", () => {
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      followUp: {
        ...BASE,
        status: AssessmentFollowUpStatus.Completed,
        startedAt: STARTED_AT,
        completedAt: addMinutes(STARTED_AT, 12),
      },
      chapters: PARTIAL_CHAPTERS,
    });

    expect(reading).toMatchObject({
      variant: AssessmentAnswerCardVariant.Content,
      pill: { tone: StatusTone.Purple, label: "Complete" },
      answer: "Answered 2 of 2 questions.",
      clockWindow: {
        startedAt: STARTED_AT,
        endedAt: addMinutes(STARTED_AT, 12),
      },
    });
  });

  test("ends an expired take at the take limit rather than at now", () => {
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      followUp: {
        ...BASE,
        status: AssessmentFollowUpStatus.Expired,
        dueAt: addMinutes(STARTED_AT, 5),
        startedAt: STARTED_AT,
      },
      chapters: PARTIAL_CHAPTERS,
    });

    expect(reading).toMatchObject({
      variant: AssessmentAnswerCardVariant.Content,
      pill: { tone: StatusTone.Red, label: "Ran out of time" },
      clockWindow: { endedAt: addMinutes(STARTED_AT, 20) },
    });
  });

  test("runs a live take's clock to now", () => {
    const now = addMinutes(STARTED_AT, 8);
    const reading = describeFollowUp({
      ...SHARED_INPUT,
      now,
      followUp: {
        ...BASE,
        status: AssessmentFollowUpStatus.InProgress,
        startedAt: STARTED_AT,
      },
      chapters: PARTIAL_CHAPTERS,
    });

    expect(reading).toMatchObject({
      pill: { label: "Live" },
      answer: "On question 2 of 2.",
      clockWindow: { endedAt: now },
    });
  });
});
