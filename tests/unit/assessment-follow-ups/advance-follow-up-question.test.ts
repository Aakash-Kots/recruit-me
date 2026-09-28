import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpQuestionMismatchError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { advanceFollowUpQuestion } from "@/server/services/assessment-follow-ups/advance-follow-up-question";

const {
  lockAssessmentForCandidateMock,
  lockFollowUpByAssessmentIdMock,
  selectedMarkersMock,
  setMock,
  valuesMock,
  transaction,
} = vi.hoisted(() => {
  const selectedMarkers = vi.fn();
  const set = vi.fn(() => ({ where: vi.fn() }));
  const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    lockFollowUpByAssessmentIdMock: vi.fn(),
    selectedMarkersMock: selectedMarkers,
    setMock: set,
    valuesMock: values,
    transaction: {
      select: vi.fn(() => ({
        from: () => ({ where: () => ({ limit: selectedMarkers }) }),
      })),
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
vi.mock(
  "@/server/services/assessment-follow-ups/helpers",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/server/services/assessment-follow-ups/helpers")
    >()),
    lockFollowUpByAssessmentId: lockFollowUpByAssessmentIdMock,
  }),
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-22T10:00:00.000Z");
const ADVANCED_AT = addMinutes(STARTED_AT, 4);

const SUBMITTED_ROW = {
  followUpQuestions: [
    { id: "q_1", prompt: "Why this schema?", suggestedMinutes: 5 },
    { id: "q_2", prompt: "What would you change?", suggestedMinutes: 10 },
  ],
};

const IN_PROGRESS_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.InProgress,
  dueAt: addMinutes(STARTED_AT, 60),
  startedAt: STARTED_AT,
  consentedAt: addMinutes(STARTED_AT, -5),
  completedAt: null,
};

const OPEN_MARKER = {
  id: "ans_1",
  questionId: "q_1",
  startedAt: STARTED_AT,
  endedAt: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function advance(questionId = "q_1", advancedAt = ADVANCED_AT) {
  return advanceFollowUpQuestion({
    userId: "usr_candidate",
    assessmentId: "asm_1",
    questionId,
    advancedAt,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("advanceFollowUpQuestion", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset().mockResolvedValue(SUBMITTED_ROW);
    lockFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(IN_PROGRESS_FOLLOW_UP);
    selectedMarkersMock.mockReset().mockResolvedValue([OPEN_MARKER]);
    setMock.mockClear();
    valuesMock.mockClear();
  });

  test("ends the open question's marker and opens the next one", async () => {
    await advance();

    expect(setMock).toHaveBeenCalledWith({ endedAt: ADVANCED_AT });
    expect(valuesMock).toHaveBeenCalledWith({
      followUpId: "fu_1",
      questionId: "q_2",
      startedAt: ADVANCED_AT,
    });
  });

  test("a repeat for an already-ended question is a no-op", async () => {
    selectedMarkersMock.mockResolvedValue([
      { ...OPEN_MARKER, endedAt: ADVANCED_AT },
    ]);

    await advance();

    expect(setMock).not.toHaveBeenCalled();
    expect(valuesMock).not.toHaveBeenCalled();
  });

  test("the last question cannot be advanced past", async () => {
    selectedMarkersMock.mockResolvedValue([
      { ...OPEN_MARKER, id: "ans_2", questionId: "q_2" },
    ]);

    await expect(advance("q_2")).rejects.toBeInstanceOf(
      AssessmentFollowUpQuestionMismatchError,
    );
  });

  test("a question not yet reached or not pinned is refused", async () => {
    selectedMarkersMock.mockResolvedValueOnce([]);
    await expect(advance("q_2")).rejects.toBeInstanceOf(
      AssessmentFollowUpQuestionMismatchError,
    );

    selectedMarkersMock.mockResolvedValueOnce([]);
    await expect(advance("q_unknown")).rejects.toBeInstanceOf(
      AssessmentFollowUpQuestionMismatchError,
    );
    expect(setMock).not.toHaveBeenCalled();
  });

  test("a follow-up that is not under way is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...IN_PROGRESS_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Completed,
      completedAt: ADVANCED_AT,
    });

    await expect(advance()).rejects.toBeInstanceOf(
      AssessmentFollowUpInvalidTransitionError,
    );
  });

  test("an advance past the take limit is refused", async () => {
    await expect(
      advance("q_1", addMinutes(STARTED_AT, 60)),
    ).rejects.toBeInstanceOf(AssessmentFollowUpClosedError);
    expect(setMock).not.toHaveBeenCalled();
  });

  test("someone else's assessment is not found", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(undefined);

    await expect(advance()).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });
});
