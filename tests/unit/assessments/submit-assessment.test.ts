import { addMilliseconds } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentDeadlinePassedError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { submitAssessment } from "@/server/services/assessments/submit-assessment";

const { findAssessmentForCandidateMock, collectAssessmentMock } = vi.hoisted(
  () => ({
    findAssessmentForCandidateMock: vi.fn(),
    collectAssessmentMock: vi.fn(),
  }),
);

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
}));
vi.mock("@/server/services/assessments/collect-assessment", () => ({
  collectAssessment: collectAssessmentMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const DUE_AT = new Date("2026-09-20T12:00:00.000Z");
const GRACE_ENDS_AT = addMilliseconds(DUE_AT, ASSESSMENT_DEADLINE_GRACE_MS);

const TIMED_ROW = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.Timed,
  dueAt: DUE_AT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("submitAssessment", () => {
  beforeEach(() => {
    findAssessmentForCandidateMock.mockReset().mockResolvedValue(TIMED_ROW);
    collectAssessmentMock.mockReset().mockResolvedValue({});
  });

  test("refuses an assessment the candidate does not own", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(null);

    await expect(
      submitAssessment({
        userId: USER_ID,
        assessmentId: ASSESSMENT_ID,
        requestedAt: DUE_AT,
      }),
    ).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });

  test("refuses an assessment that is not in progress without collecting", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...TIMED_ROW,
      status: AssessmentStatus.Submitted,
    });

    await expect(
      submitAssessment({
        userId: USER_ID,
        assessmentId: ASSESSMENT_ID,
        requestedAt: DUE_AT,
      }),
    ).rejects.toBeInstanceOf(AssessmentInvalidTransitionError);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });

  test("refuses a timed submit exactly when the grace runs out", async () => {
    await expect(
      submitAssessment({
        userId: USER_ID,
        assessmentId: ASSESSMENT_ID,
        requestedAt: GRACE_ENDS_AT,
      }),
    ).rejects.toBeInstanceOf(AssessmentDeadlinePassedError);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });

  test("accepts a timed submit a millisecond before the grace runs out", async () => {
    await submitAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      requestedAt: addMilliseconds(GRACE_ENDS_AT, -1),
    });

    expect(collectAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        reason: AssessmentCollectionReason.Submitted,
      }),
    );
  });

  test("never guards a take-home's deadline", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...TIMED_ROW,
      format: AssessmentFormat.TakeHome,
    });

    await submitAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      requestedAt: addMilliseconds(GRACE_ENDS_AT, 60_000),
    });

    expect(collectAssessmentMock).toHaveBeenCalledOnce();
  });
});
