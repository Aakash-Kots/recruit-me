import { addMilliseconds } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import {
  AssessmentDeadlineJobDecision,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentInvalidTransitionError } from "@/lib/errors/assessments";
import { expireUnstartedAssessment } from "@/server/services/assessments/expire-unstarted-assessment";

const { findAssessmentByIdMock, transitionAssessmentMock, inngestSendMock } =
  vi.hoisted(() => ({
    findAssessmentByIdMock: vi.fn(),
    transitionAssessmentMock: vi.fn(),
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
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const START_BY = new Date("2026-09-20T12:00:00.000Z");
const GRACE_ENDS_AT = addMilliseconds(START_BY, ASSESSMENT_DEADLINE_GRACE_MS);

const READY_ROW = {
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.OwnHarness,
  status: AssessmentStatus.Ready,
  format: AssessmentFormat.Timed,
  startBy: START_BY,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("expireUnstartedAssessment", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(READY_ROW);
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("expires the row from the status it was read in, then freezes it", async () => {
    const decision = await expireUnstartedAssessment({
      assessmentId: ASSESSMENT_ID,
      startBy: START_BY,
      now: GRACE_ENDS_AT,
    });

    expect(decision).toBe(AssessmentDeadlineJobDecision.Act);
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        to: AssessmentStatus.Expired,
        expectedFrom: AssessmentStatus.Ready,
        milestoneAt: GRACE_ENDS_AT,
      }),
    );
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-freeze-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });

  test("expires a job simulation without freezing, since it has no repository", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...READY_ROW,
      kind: AssessmentKind.Simulation,
      environment: null,
    });

    await expect(
      expireUnstartedAssessment({
        assessmentId: ASSESSMENT_ID,
        startBy: START_BY,
        now: GRACE_ENDS_AT,
      }),
    ).resolves.toBe(AssessmentDeadlineJobDecision.Act);
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: AssessmentStatus.Expired }),
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("settles without freezing when a Start wins the race", async () => {
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );

    await expect(
      expireUnstartedAssessment({
        assessmentId: ASSESSMENT_ID,
        startBy: START_BY,
        now: GRACE_ENDS_AT,
      }),
    ).resolves.toBe(AssessmentDeadlineJobDecision.AlreadySettled);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("leaves a started row alone", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...READY_ROW,
      status: AssessmentStatus.InProgress,
    });

    await expect(
      expireUnstartedAssessment({
        assessmentId: ASSESSMENT_ID,
        startBy: START_BY,
        now: GRACE_ENDS_AT,
      }),
    ).resolves.toBe(AssessmentDeadlineJobDecision.AlreadySettled);
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
  });
});
