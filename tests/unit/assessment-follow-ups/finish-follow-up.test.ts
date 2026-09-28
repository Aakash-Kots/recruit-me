import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { finishFollowUp } from "@/server/services/assessment-follow-ups/finish-follow-up";

const {
  lockAssessmentForCandidateMock,
  lockFollowUpByAssessmentIdMock,
  transitionFollowUpMock,
  inngestSendMock,
  setMock,
  transaction,
} = vi.hoisted(() => {
  const set = vi.fn(() => ({ where: vi.fn() }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    lockFollowUpByAssessmentIdMock: vi.fn(),
    transitionFollowUpMock: vi.fn(),
    inngestSendMock: vi.fn(),
    setMock: set,
    transaction: { update: vi.fn(() => ({ set })) },
  };
});

vi.mock("@/server/db/client", () => ({
  db: {
    transaction: async (run: (tx: typeof transaction) => Promise<unknown>) =>
      run(transaction),
  },
  dbRead: {},
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForCandidate: lockAssessmentForCandidateMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  lockFollowUpByAssessmentId: lockFollowUpByAssessmentIdMock,
}));
vi.mock("@/server/services/assessment-follow-ups/transition-follow-up", () => ({
  transitionFollowUp: transitionFollowUpMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-22T10:00:00.000Z");
const FINISHED_AT = addMinutes(STARTED_AT, 12);

const IN_PROGRESS_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.InProgress,
  startedAt: STARTED_AT,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function finish() {
  return finishFollowUp({
    userId: "usr_candidate",
    assessmentId: "asm_1",
    finishedAt: FINISHED_AT,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("finishFollowUp", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset().mockResolvedValue({});
    lockFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(IN_PROGRESS_FOLLOW_UP);
    transitionFollowUpMock.mockReset();
    inngestSendMock.mockReset();
    setMock.mockClear();
  });

  test("closes the open answer, completes the follow-up and sends the close", async () => {
    await finish();

    expect(setMock).toHaveBeenCalledWith({ endedAt: FINISHED_AT });
    expect(transitionFollowUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        followUpId: "fu_1",
        to: AssessmentFollowUpStatus.Completed,
        expectedFrom: AssessmentFollowUpStatus.InProgress,
        milestoneAt: FINISHED_AT,
      }),
    );
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: "assessment-follow-up-closed-asm_1",
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId: "asm_1" },
    });
  });

  test("a repeat finish writes and sends nothing", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...IN_PROGRESS_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Completed,
    });

    await finish();

    expect(setMock).not.toHaveBeenCalled();
    expect(transitionFollowUpMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a pending or expired follow-up cannot be finished", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce({
      ...IN_PROGRESS_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Pending,
    });
    await expect(finish()).rejects.toBeInstanceOf(
      AssessmentFollowUpInvalidTransitionError,
    );

    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce({
      ...IN_PROGRESS_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Expired,
    });
    await expect(finish()).rejects.toBeInstanceOf(
      AssessmentFollowUpInvalidTransitionError,
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a lost transition sends nothing", async () => {
    transitionFollowUpMock.mockRejectedValue(
      new AssessmentFollowUpInvalidTransitionError(),
    );

    await expect(finish()).rejects.toBeInstanceOf(
      AssessmentFollowUpInvalidTransitionError,
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("someone else's assessment and a missing follow-up are not found", async () => {
    lockAssessmentForCandidateMock.mockResolvedValueOnce(undefined);
    await expect(finish()).rejects.toBeInstanceOf(AssessmentNotFoundError);

    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce(undefined);
    await expect(finish()).rejects.toBeInstanceOf(
      AssessmentFollowUpNotFoundError,
    );
  });
});
