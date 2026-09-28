import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentRecordingWindowClosedError } from "@/lib/errors/assessment-recordings";
import { beginRecording } from "@/server/services/assessment-recordings/begin-recording";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const { lockAssessmentForCandidateMock, findLiveRecordingMock } = vi.hoisted(() => ({
  lockAssessmentForCandidateMock: vi.fn(),
  findLiveRecordingMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForCandidate: lockAssessmentForCandidateMock,
}));
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findLiveRecording: findLiveRecordingMock,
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respond(query: RecordedQuery): unknown[] {
  if (query.operation === RecordedOperation.Insert) {
    return [{ recordingId: "rec_1", startedAt: NOW }];
  }
  return [{ total: 0 }];
}

function beginWorkSession() {
  const { database } = createRecordingDatabase(respond);
  return beginRecording({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    kind: AssessmentRecordingKind.WorkSession,
    now: NOW,
    database: withRecordedTransaction(database),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("beginRecording", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock.mockReset();
    findLiveRecordingMock.mockReset().mockResolvedValue(null);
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
    },
  );
});
