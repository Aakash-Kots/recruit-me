import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { consentToFollowUp } from "@/server/services/assessment-follow-ups/consent-to-follow-up";

const {
  lockAssessmentForCandidateMock,
  lockFollowUpByAssessmentIdMock,
  setMock,
  transaction,
} = vi.hoisted(() => {
  const set = vi.fn(() => ({ where: vi.fn() }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    lockFollowUpByAssessmentIdMock: vi.fn(),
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

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-22T10:00:00.000Z");
const REQUESTED_AT = addMinutes(DUE_AT, -30);

const PENDING_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.Pending,
  dueAt: DUE_AT,
  consentedAt: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function consent(requestedAt = REQUESTED_AT) {
  return consentToFollowUp({
    userId: "usr_candidate",
    assessmentId: "asm_1",
    requestedAt,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("consentToFollowUp", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue({ status: AssessmentStatus.Submitted });
    lockFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(PENDING_FOLLOW_UP);
    setMock.mockClear();
  });

  test("stamps consent on an open pending follow-up", async () => {
    await consent();

    expect(setMock).toHaveBeenCalledWith({ consentedAt: REQUESTED_AT });
  });

  test("a repeat consent writes nothing", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      consentedAt: addMinutes(REQUESTED_AT, -5),
    });

    await consent();

    expect(setMock).not.toHaveBeenCalled();
  });

  test("a take already under way is a no-op, even past the due date", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      status: AssessmentFollowUpStatus.InProgress,
    });

    await consent(addMinutes(DUE_AT, 5));

    expect(setMock).not.toHaveBeenCalled();
  });

  test("consent at or after the due date is refused", async () => {
    await expect(consent(DUE_AT)).rejects.toBeInstanceOf(
      AssessmentFollowUpClosedError,
    );
    expect(setMock).not.toHaveBeenCalled();
  });

  test("an expired follow-up is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      status: AssessmentFollowUpStatus.Expired,
    });

    await expect(consent()).rejects.toBeInstanceOf(
      AssessmentFollowUpClosedError,
    );
  });

  test("a completed attempt is refused", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      status: AssessmentStatus.Completed,
    });

    await expect(consent()).rejects.toBeInstanceOf(
      AssessmentFollowUpClosedError,
    );
  });

  test("someone else's assessment and a missing follow-up are not found", async () => {
    lockAssessmentForCandidateMock.mockResolvedValueOnce(undefined);
    await expect(consent()).rejects.toBeInstanceOf(AssessmentNotFoundError);

    lockFollowUpByAssessmentIdMock.mockResolvedValueOnce(undefined);
    await expect(consent()).rejects.toBeInstanceOf(
      AssessmentFollowUpNotFoundError,
    );
  });
});
