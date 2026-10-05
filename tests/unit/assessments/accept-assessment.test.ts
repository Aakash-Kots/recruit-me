import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION } from "@/lib/constants/assessment-follow-ups";
import {
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import { ASSESSMENT_RECORDING_CONSENT_VERSION } from "@/lib/constants/assessment-recordings";
import {
  AssessmentClockState,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { AssessmentRecordingConsentRequiredError } from "@/lib/errors/assessment-recordings";
import { roleAssessment } from "@/server/db/schema";
import { acceptAssessment } from "@/server/services/assessments/accept-assessment";

const {
  lockAssessmentForCandidateMock,
  readAssessmentClockMock,
  transitionAssessmentMock,
  createCaptureScopeMock,
  inngestSendMock,
  fromMock,
  limitMock,
  transaction,
} = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  return {
    lockAssessmentForCandidateMock: vi.fn(),
    readAssessmentClockMock: vi.fn(),
    transitionAssessmentMock: vi.fn(),
    createCaptureScopeMock: vi.fn(),
    inngestSendMock: vi.fn(),
    fromMock: from,
    limitMock: limit,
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
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/services/capture/create-capture-scope", () => ({
  createCaptureScope: createCaptureScopeMock,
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
  roleAssessmentId: "ra_1",
  candidateProfileId: "cand_1",
  status: AssessmentStatus.Invited,
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startWindowHours: null,
  screenRecordingRequired: false,
  dueAt: null,
  followUpQuestions: null,
};

const LOCKED_TIMED = {
  ...LOCKED_TAKE_HOME,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 90,
  startWindowHours: 72,
};

const LOCKED_RECORDED = {
  ...LOCKED_TIMED,
  environment: AssessmentEnvironment.OwnHarness,
  screenRecordingRequired: true,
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
    fromMock.mockClear();
    // The GitHub link is read first, then a take-home's role assessment.
    limitMock
      .mockReset()
      .mockResolvedValueOnce([{ id: "gh_1" }])
      .mockResolvedValueOnce([{ deadlineDays: 3 }]);
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    createCaptureScopeMock.mockReset().mockResolvedValue(undefined);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("stamps a timed assessment's start-by and leaves it without a due date", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TIMED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: false,
      requestedAt: REQUESTED_AT,
    });

    expect(fromMock).not.toHaveBeenCalledWith(roleAssessment);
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
      acknowledgedRecording: false,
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

  test("fixes a take-home's due date from its role assessment's window, with no start-by", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TAKE_HOME);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: false,
      requestedAt: REQUESTED_AT,
    });

    expect(fromMock).toHaveBeenCalledWith(roleAssessment);
    const [transition] = transitionAssessmentMock.mock.calls[0] ?? [];
    expect(transition).toMatchObject({
      to: AssessmentStatus.Accepted,
      dueAt: new Date("2026-09-23T11:00:00.000Z"),
    });
    expect(transition).not.toHaveProperty("startBy");
    expect(inngestSendMock).toHaveBeenCalledWith([
      expect.objectContaining({ name: INNGEST_EVENT_ASSESSMENT_PROVISION }),
    ]);
  });

  test("refuses a recorded assessment the candidate has not agreed to record", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_RECORDED);

    await expect(
      acceptAssessment({
        userId: USER_ID,
        assessmentId: ASSESSMENT_ID,
        acknowledgedRecording: false,
        requestedAt: REQUESTED_AT,
      }),
    ).rejects.toBeInstanceOf(AssessmentRecordingConsentRequiredError);
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
  });

  test("stamps the recording consent and the recorded disclosure on a recorded accept", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_RECORDED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: true,
      requestedAt: REQUESTED_AT,
    });

    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        disclosureVersion: AssessmentDisclosureVersion.V10,
        recordingConsentVersion: ASSESSMENT_RECORDING_CONSENT_VERSION,
        milestoneAt: REQUESTED_AT,
      }),
    );
  });

  test("an unrecorded accept stamps no consent, whatever the checkbox said", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TIMED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: true,
      requestedAt: REQUESTED_AT,
    });

    const [transition] = transitionAssessmentMock.mock.calls[0] ?? [];
    expect(transition).not.toHaveProperty("recordingConsentVersion");
  });

  test("stamps the follow-up disclosure only when a follow-up is pinned", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...LOCKED_TIMED,
      followUpQuestions: [
        { id: "q_1", prompt: "Why this schema?", suggestedMinutes: 5 },
      ],
    });

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: false,
      requestedAt: REQUESTED_AT,
    });

    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        followUpDisclosureVersion: ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION,
      }),
    );
  });

  test("an attempt without a follow-up stamps no follow-up disclosure", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TIMED);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: false,
      requestedAt: REQUESTED_AT,
    });

    const [transition] = transitionAssessmentMock.mock.calls[0] ?? [];
    expect(transition).not.toHaveProperty("followUpDisclosureVersion");
  });

  test("opens the capture scope at the accept, from the accepted row", async () => {
    const accepted = { ...LOCKED_TAKE_HOME, status: AssessmentStatus.Accepted };
    lockAssessmentForCandidateMock.mockResolvedValue(LOCKED_TAKE_HOME);
    transitionAssessmentMock.mockResolvedValue(accepted);

    await acceptAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      acknowledgedRecording: false,
      requestedAt: REQUESTED_AT,
    });

    expect(createCaptureScopeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: {
          kind: CaptureScopeKind.Assessment,
          assessmentId: ASSESSMENT_ID,
        },
        attempt: accepted,
        startedAt: REQUESTED_AT,
      }),
    );
  });
});
