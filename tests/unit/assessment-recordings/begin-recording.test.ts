import { addMinutes } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentRecordingConsentRequiredError,
  AssessmentRecordingWindowClosedError,
} from "@/lib/errors/assessment-recordings";
import { beginRecording } from "@/server/services/assessment-recordings/begin-recording";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const {
  lockAssessmentForCandidateMock,
  findLiveRecordingMock,
  lockFollowUpByAssessmentIdMock,
  markWorkSessionRecordingLiveMock,
} = vi.hoisted(() => ({
  lockAssessmentForCandidateMock: vi.fn(),
  findLiveRecordingMock: vi.fn(),
  lockFollowUpByAssessmentIdMock: vi.fn(),
  markWorkSessionRecordingLiveMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/cache/work-session-recording-live", () => ({
  markWorkSessionRecordingLive: markWorkSessionRecordingLiveMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForCandidate: lockAssessmentForCandidateMock,
}));
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findLiveRecording: findLiveRecordingMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/services/assessment-follow-ups/helpers")>()),
  lockFollowUpByAssessmentId: lockFollowUpByAssessmentIdMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const NOW = new Date("2026-10-01T09:00:00.000Z");

const CONSENTED_ROW = {
  screenRecordingRequired: true,
  recordingConsentedAt: new Date("2026-09-30T09:00:00.000Z"),
};

const DUE_AT = addMinutes(NOW, 60);

const SUBMITTED_ROW = {
  id: ASSESSMENT_ID,
  status: AssessmentStatus.Submitted,
  followUpQuestions: [{ id: "q_1", prompt: "Walk us through it", suggestedMinutes: 5 }],
};

const CONSENTED_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.Pending,
  dueAt: DUE_AT,
  consentedAt: addMinutes(NOW, -5),
  startedAt: null,
  completedAt: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respond(query: RecordedQuery): unknown[] {
  if (query.operation === RecordedOperation.Insert) {
    return [{ recordingId: "rec_1", startedAt: NOW }];
  }
  return [{ total: 0 }];
}

function begin(kind: AssessmentRecordingKind) {
  const { database } = createRecordingDatabase(respond);
  return beginRecording({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    kind,
    now: NOW,
    database: withRecordedTransaction(database),
  });
}

function beginWorkSession() {
  return begin(AssessmentRecordingKind.WorkSession);
}

function beginFollowUp() {
  return begin(AssessmentRecordingKind.FollowUp);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("beginRecording", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset();
    findLiveRecordingMock.mockReset().mockResolvedValue(null);
    markWorkSessionRecordingLiveMock.mockReset().mockResolvedValue(undefined);
  });

  test.each([AssessmentStatus.Ready, AssessmentStatus.InProgress])(
    "a %s assessment begins a take",
    async (status) => {
      lockAssessmentForCandidateMock.mockResolvedValue({ ...CONSENTED_ROW, status });

      await expect(beginWorkSession()).resolves.toEqual({
        recordingId: "rec_1",
        startedAt: NOW,
      });
    },
  );

  test.each([AssessmentStatus.Accepted, AssessmentStatus.Submitted, AssessmentStatus.Expired])(
    "a %s assessment refuses with the window closed",
    async (status) => {
      lockAssessmentForCandidateMock.mockResolvedValue({ ...CONSENTED_ROW, status });

      await expect(beginWorkSession()).rejects.toBeInstanceOf(
        AssessmentRecordingWindowClosedError,
      );
      expect(markWorkSessionRecordingLiveMock).not.toHaveBeenCalled();
    },
  );

  test("a work-session take marks the session live before its first segment lands", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...CONSENTED_ROW,
      status: AssessmentStatus.InProgress,
    });

    await beginWorkSession();

    expect(markWorkSessionRecordingLiveMock).toHaveBeenCalledWith(ASSESSMENT_ID);
  });
});

describe("beginRecording for a follow-up", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset().mockResolvedValue(SUBMITTED_ROW);
    lockFollowUpByAssessmentIdMock.mockReset().mockResolvedValue(CONSENTED_FOLLOW_UP);
    findLiveRecordingMock.mockReset().mockResolvedValue(null);
    markWorkSessionRecordingLiveMock.mockReset().mockResolvedValue(undefined);
  });

  test("a consented pending follow-up before its due date begins a take", async () => {
    await expect(beginFollowUp()).resolves.toEqual({ recordingId: "rec_1", startedAt: NOW });
    expect(markWorkSessionRecordingLiveMock).not.toHaveBeenCalled();
  });

  test("an in-progress follow-up inside its take limit begins a take past the due date", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      status: AssessmentFollowUpStatus.InProgress,
      dueAt: addMinutes(NOW, -1),
      startedAt: addMinutes(NOW, -2),
    });

    await expect(beginFollowUp()).resolves.toEqual({ recordingId: "rec_1", startedAt: NOW });
  });

  test("a follow-up without consent refuses", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      consentedAt: null,
    });

    await expect(beginFollowUp()).rejects.toBeInstanceOf(
      AssessmentRecordingConsentRequiredError,
    );
  });

  test("a pending follow-up past its due date refuses", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      dueAt: NOW,
    });

    await expect(beginFollowUp()).rejects.toBeInstanceOf(AssessmentRecordingWindowClosedError);
  });

  test.each([AssessmentFollowUpStatus.Completed, AssessmentFollowUpStatus.Expired])(
    "a %s follow-up refuses",
    async (status) => {
      lockFollowUpByAssessmentIdMock.mockResolvedValue({ ...CONSENTED_FOLLOW_UP, status });

      await expect(beginFollowUp()).rejects.toBeInstanceOf(
        AssessmentRecordingWindowClosedError,
      );
    },
  );

  test("an assessment with no follow-up refuses", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue(null);

    await expect(beginFollowUp()).rejects.toBeInstanceOf(AssessmentRecordingWindowClosedError);
  });

  test("an assessment that is not submitted refuses", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...SUBMITTED_ROW,
      status: AssessmentStatus.Completed,
    });

    await expect(beginFollowUp()).rejects.toBeInstanceOf(AssessmentRecordingWindowClosedError);
  });
});
