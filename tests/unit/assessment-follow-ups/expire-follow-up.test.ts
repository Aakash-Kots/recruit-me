import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { expireFollowUp } from "@/server/services/assessment-follow-ups/expire-follow-up";

const {
  findAssessmentByIdMock,
  findFollowUpByAssessmentIdMock,
  transitionFollowUpMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  findFollowUpByAssessmentIdMock: vi.fn(),
  transitionFollowUpMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  db: {
    transaction: (callback: (transaction: object) => unknown) => callback({}),
  },
  dbRead: {},
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentById: findAssessmentByIdMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  findFollowUpByAssessmentId: findFollowUpByAssessmentIdMock,
}));
vi.mock("@/server/services/assessment-follow-ups/transition-follow-up", () => ({
  transitionFollowUp: transitionFollowUpMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const DUE_AT = new Date("2026-09-22T10:00:00.000Z");

const PINNED_ROW = {
  followUpQuestions: [
    { id: "q_1", prompt: "Why this schema?", suggestedMinutes: 5 },
    { id: "q_2", prompt: "What would you change?", suggestedMinutes: 10 },
  ],
};

const PENDING_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.Pending,
  dueAt: DUE_AT,
  startedAt: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("expireFollowUp", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(PINNED_ROW);
    findFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(PENDING_FOLLOW_UP);
    transitionFollowUpMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("expires a pending follow-up at its due date and announces the close", async () => {
    const resolution = await expireFollowUp({
      assessmentId: ASSESSMENT_ID,
      now: DUE_AT,
    });

    expect(resolution.decision).toBe(AssessmentDeadlineJobDecision.Act);
    expect(transitionFollowUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        followUpId: "fu_1",
        to: AssessmentFollowUpStatus.Expired,
        expectedFrom: AssessmentFollowUpStatus.Pending,
      }),
    );
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-follow-up-closed-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });

  test("a take under way pushes the close out to its time limit", async () => {
    const startedAt = addMinutes(DUE_AT, -1);
    findFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      status: AssessmentFollowUpStatus.InProgress,
      startedAt,
    });

    const resolution = await expireFollowUp({
      assessmentId: ASSESSMENT_ID,
      now: DUE_AT,
    });

    expect(resolution).toEqual({
      decision: AssessmentDeadlineJobDecision.NotYetDue,
      expiresAt: addMinutes(startedAt, 30),
    });
    expect(transitionFollowUpMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a completed follow-up is left alone", async () => {
    findFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Completed,
    });

    const resolution = await expireFollowUp({
      assessmentId: ASSESSMENT_ID,
      now: DUE_AT,
    });

    expect(resolution.decision).toBe(
      AssessmentDeadlineJobDecision.AlreadySettled,
    );
    expect(transitionFollowUpMock).not.toHaveBeenCalled();
  });

  test("losing the write to a finish re-reads and settles without announcing", async () => {
    findFollowUpByAssessmentIdMock
      .mockResolvedValueOnce({
        ...PENDING_FOLLOW_UP,
        status: AssessmentFollowUpStatus.InProgress,
        startedAt: addMinutes(DUE_AT, -60),
      })
      .mockResolvedValueOnce({
        ...PENDING_FOLLOW_UP,
        status: AssessmentFollowUpStatus.Completed,
      });
    transitionFollowUpMock.mockRejectedValue(
      new AssessmentFollowUpInvalidTransitionError(),
    );

    const resolution = await expireFollowUp({
      assessmentId: ASSESSMENT_ID,
      now: DUE_AT,
    });

    expect(resolution.decision).toBe(
      AssessmentDeadlineJobDecision.AlreadySettled,
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a missing follow-up is refused", async () => {
    findFollowUpByAssessmentIdMock.mockResolvedValue(undefined);

    await expect(
      expireFollowUp({ assessmentId: ASSESSMENT_ID, now: DUE_AT }),
    ).rejects.toBeInstanceOf(AssessmentFollowUpNotFoundError);
  });
});
