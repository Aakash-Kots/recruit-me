import { addMilliseconds } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentDeadlineJobDecision,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentDeadlineJobEarlyError,
  AssessmentInvalidTransitionError,
} from "@/lib/errors/assessments";
import { enforceAssessmentDeadline } from "@/server/services/assessments/enforce-assessment-deadline";

const { findAssessmentByIdMock, collectAssessmentMock } = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  collectAssessmentMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentById: findAssessmentByIdMock,
}));
vi.mock("@/server/services/assessments/collect-assessment", () => ({
  collectAssessment: collectAssessmentMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const DUE_AT = new Date("2026-09-20T12:00:00.000Z");
const GRACE_ENDS_AT = addMilliseconds(DUE_AT, ASSESSMENT_DEADLINE_GRACE_MS);

const IN_PROGRESS_ROW = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.Timed,
  collectionReason: null,
  dueAt: DUE_AT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("enforceAssessmentDeadline", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(IN_PROGRESS_ROW);
    collectAssessmentMock.mockReset().mockResolvedValue({});
  });

  test("collects an overdue row as time expired", async () => {
    const decision = await enforceAssessmentDeadline({
      assessmentId: ASSESSMENT_ID,
      dueAt: DUE_AT,
      now: GRACE_ENDS_AT,
    });

    expect(decision).toBe(AssessmentDeadlineJobDecision.Act);
    expect(collectAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        reason: AssessmentCollectionReason.TimeExpired,
      }),
    );
  });

  test("settles when a cancel wins the race against collect", async () => {
    collectAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );

    await expect(
      enforceAssessmentDeadline({
        assessmentId: ASSESSMENT_ID,
        dueAt: DUE_AT,
        now: GRACE_ENDS_AT,
      }),
    ).resolves.toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });

  test("throws a retriable error when it wakes early", async () => {
    await expect(
      enforceAssessmentDeadline({
        assessmentId: ASSESSMENT_ID,
        dueAt: DUE_AT,
        now: addMilliseconds(GRACE_ENDS_AT, -1),
      }),
    ).rejects.toBeInstanceOf(AssessmentDeadlineJobEarlyError);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });

  test("re-collects a row it already collected, so a lost send is retried", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...IN_PROGRESS_ROW,
      status: AssessmentStatus.Submitted,
      collectionReason: AssessmentCollectionReason.TimeExpired,
    });

    await enforceAssessmentDeadline({
      assessmentId: ASSESSMENT_ID,
      dueAt: DUE_AT,
      now: GRACE_ENDS_AT,
    });

    expect(collectAssessmentMock).toHaveBeenCalledOnce();
  });

  test("leaves a row the candidate submitted alone", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...IN_PROGRESS_ROW,
      status: AssessmentStatus.Submitted,
      collectionReason: AssessmentCollectionReason.Submitted,
    });

    await expect(
      enforceAssessmentDeadline({
        assessmentId: ASSESSMENT_ID,
        dueAt: DUE_AT,
        now: GRACE_ENDS_AT,
      }),
    ).resolves.toBe(AssessmentDeadlineJobDecision.AlreadySettled);
    expect(collectAssessmentMock).not.toHaveBeenCalled();
  });
});
