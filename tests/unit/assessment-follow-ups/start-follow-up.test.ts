import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import {
  AssessmentRecordingConsentRequiredError,
  AssessmentRecordingNotLiveError,
} from "@/lib/errors/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { startFollowUp } from "@/server/services/assessment-follow-ups/start-follow-up";

const {
  lockAssessmentForCandidateMock,
  lockFollowUpByAssessmentIdMock,
  findLiveRecordingMock,
  transitionFollowUpMock,
  setMock,
  valuesMock,
  transaction,
} = vi.hoisted(() => {
  const set = vi.fn(() => ({ where: vi.fn() }));
  const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    lockFollowUpByAssessmentIdMock: vi.fn(),
    findLiveRecordingMock: vi.fn(),
    transitionFollowUpMock: vi.fn(),
    setMock: set,
    valuesMock: values,
    transaction: {
      update: vi.fn(() => ({ set })),
      insert: vi.fn(() => ({ values })),
    },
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
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findLiveRecording: findLiveRecordingMock,
}));
vi.mock("@/server/services/assessment-follow-ups/transition-follow-up", () => ({
  transitionFollowUp: transitionFollowUpMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-22T10:00:00.000Z");
const STARTED_AT = addMinutes(DUE_AT, -30);

const SUBMITTED_ROW = {
  status: AssessmentStatus.Submitted,
  followUpQuestions: [
    { id: "q_1", prompt: "Why this schema?", suggestedMinutes: 5 },
    { id: "q_2", prompt: "What would you change?", suggestedMinutes: 10 },
  ],
};

const CONSENTED_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.Pending,
  dueAt: DUE_AT,
  consentedAt: addMinutes(STARTED_AT, -5),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function start(startedAt = STARTED_AT) {
  return startFollowUp({
    userId: "usr_candidate",
    assessmentId: "asm_1",
    startedAt,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("startFollowUp", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset().mockResolvedValue(SUBMITTED_ROW);
    lockFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(CONSENTED_FOLLOW_UP);
    findLiveRecordingMock.mockReset().mockResolvedValue({ id: "rec_1" });
    transitionFollowUpMock.mockReset();
    setMock.mockClear();
    valuesMock.mockClear();
  });

  test("starts the clock, links the take and opens the first question", async () => {
    await start();

    expect(findLiveRecordingMock).toHaveBeenCalledWith(
      expect.objectContaining({ kind: AssessmentRecordingKind.FollowUp }),
    );
    expect(transitionFollowUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        followUpId: "fu_1",
        to: AssessmentFollowUpStatus.InProgress,
        expectedFrom: AssessmentFollowUpStatus.Pending,
        milestoneAt: STARTED_AT,
      }),
    );
    expect(setMock).toHaveBeenCalledWith({ recordingId: "rec_1" });
    expect(valuesMock).toHaveBeenCalledWith({
      followUpId: "fu_1",
      questionId: "q_1",
      startedAt: STARTED_AT,
    });
  });

  test("a follow-up already under way is a no-op", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      status: AssessmentFollowUpStatus.InProgress,
    });

    await start(addMinutes(DUE_AT, 5));

    expect(transitionFollowUpMock).not.toHaveBeenCalled();
    expect(valuesMock).not.toHaveBeenCalled();
  });

  test("a start at or after the due date is refused", async () => {
    await expect(start(DUE_AT)).rejects.toBeInstanceOf(
      AssessmentFollowUpClosedError,
    );
    expect(transitionFollowUpMock).not.toHaveBeenCalled();
  });

  test("an expired or completed follow-up is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce({
      ...CONSENTED_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Expired,
    });
    await expect(start()).rejects.toBeInstanceOf(AssessmentFollowUpClosedError);

    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce({
      ...CONSENTED_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Completed,
    });
    await expect(start()).rejects.toBeInstanceOf(AssessmentFollowUpClosedError);
  });

  test("an assessment that moved past Submitted is refused", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...SUBMITTED_ROW,
      status: AssessmentStatus.Completed,
    });

    await expect(start()).rejects.toBeInstanceOf(AssessmentFollowUpClosedError);
  });

  test("a follow-up with no questions pinned is refused", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...SUBMITTED_ROW,
      followUpQuestions: [],
    });

    await expect(start()).rejects.toBeInstanceOf(AssessmentFollowUpClosedError);
  });

  test("a start before consent is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      consentedAt: null,
    });

    await expect(start()).rejects.toBeInstanceOf(
      AssessmentRecordingConsentRequiredError,
    );
  });

  test("a start with no live take is refused", async () => {
    findLiveRecordingMock.mockResolvedValue(null);

    await expect(start()).rejects.toBeInstanceOf(
      AssessmentRecordingNotLiveError,
    );
    expect(transitionFollowUpMock).not.toHaveBeenCalled();
  });

  test("someone else's assessment and a missing follow-up are not found", async () => {
    lockAssessmentForCandidateMock.mockResolvedValueOnce(undefined);
    await expect(start()).rejects.toBeInstanceOf(AssessmentNotFoundError);

    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce(undefined);
    await expect(start()).rejects.toBeInstanceOf(
      AssessmentFollowUpNotFoundError,
    );
  });
});
