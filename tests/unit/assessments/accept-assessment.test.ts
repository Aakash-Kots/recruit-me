import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import {
  AssessmentClockState,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { acceptAssessment } from "@/server/services/assessments/accept-assessment";

const {
  lockAssessmentForCandidateMock,
  readAssessmentClockMock,
  findBriefForOrganizationMock,
  transitionAssessmentMock,
  inngestSendMock,
  transaction,
} = vi.hoisted(() => {
  const limit = vi.fn(async () => [{ id: "gh_1" }]);
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    readAssessmentClockMock: vi.fn(),
    findBriefForOrganizationMock: vi.fn(),
    transitionAssessmentMock: vi.fn(),
    inngestSendMock: vi.fn(),
    transaction: { select: vi.fn(() => ({ from })) },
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
  readAssessmentClock: readAssessmentClockMock,
}));
vi.mock("@/server/services/assessment-briefs/helpers", () => ({
  findBriefForOrganization: findBriefForOrganizationMock,
}));
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const REQUESTED_AT = new Date("2026-09-20T10:15:00.000Z");

const LOCKED_TAKE_HOME = {
  id: ASSESSMENT_ID,
  organizationId: "org_1",
  briefId: "brief_1",
  candidateProfileId: "cand_1",
  status: AssessmentStatus.Invited,
  environment: AssessmentEnvironment.Local,
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startWindowHours: null,
  dueAt: null,
};

const LOCKED_TIMED = {
  ...LOCKED_TAKE_HOME,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 90,
  startWindowHours: 72,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("acceptAssessment", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset();
    readAssessmentClockMock.mockReset().mockResolvedValue({
      clock: AssessmentClockState.OnTime,
      invitation: {
        expiresAt: new Date("2026-09-27T09:00:00.000Z"),
        timeZone: "UTC",
      },
    });
    findBriefForOrganizationMock
      .mockReset()
      .mockResolvedValue({ deadlineDays: 7 });
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("stamps a timed assessment's start-by and leaves it without a due date", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TIMED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      requestedAt: REQUESTED_AT,
    });

    expect(findBriefForOrganizationMock).not.toHaveBeenCalled();
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: AssessmentStatus.Accepted,
        dueAt: null,
        startBy: new Date("2026-09-23T11:00:00.000Z"),
      }),
    );
  });

  test("a timed accept also opens the start window's expiry job", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TIMED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      requestedAt: REQUESTED_AT,
    });

    expect(inngestSendMock).toHaveBeenCalledWith([
      expect.objectContaining({ name: INNGEST_EVENT_ASSESSMENT_PROVISION }),
      {
        id: `assessment-start-window-${ASSESSMENT_ID}`,
        name: INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
        data: {
          assessmentId: ASSESSMENT_ID,
          startBy: "2026-09-23T11:00:00.000Z",
        },
      },
    ]);
  });

  test("still fixes a take-home's due date from the brief, with no start-by", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TAKE_HOME);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      requestedAt: REQUESTED_AT,
    });

    expect(findBriefForOrganizationMock).toHaveBeenCalledWith(
      expect.objectContaining({ briefId: "brief_1" }),
    );
    const [transition] = transitionAssessmentMock.mock.calls[0] ?? [];
    expect(transition).toMatchObject({
      to: AssessmentStatus.Accepted,
      dueAt: expect.any(Date),
    });
    expect(transition).not.toHaveProperty("startBy");
    expect(inngestSendMock).toHaveBeenCalledWith([
      expect.objectContaining({ name: INNGEST_EVENT_ASSESSMENT_PROVISION }),
    ]);
  });
});
