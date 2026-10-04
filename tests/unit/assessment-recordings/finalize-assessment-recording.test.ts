import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AssessmentRecordingUploadWindowOpenError } from "@/lib/errors/assessment-recordings";
import { finalizeAssessmentRecording } from "@/server/services/assessment-recordings/finalize-assessment-recording";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  type RecordedQuery,
} from "../_recording-database";

const {
  findAssessmentByIdMock,
  removeObjectsMock,
  sendAttemptCaptureScopeAppendedMock,
} = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  removeObjectsMock: vi.fn(),
  sendAttemptCaptureScopeAppendedMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentById: findAssessmentByIdMock,
}));
vi.mock("@/server/storage", () => ({ removeObjects: removeObjectsMock }));
vi.mock(
  "@/server/services/capture/send-attempt-capture-scope-appended",
  () => ({
    sendAttemptCaptureScopeAppended: sendAttemptCaptureScopeAppendedMock,
  }),
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FinalizeScenario = {
  takes: readonly Record<string, unknown>[];
  stamps?: readonly Record<string, unknown>[];
  /** Appended to as storage removals and row deletes happen, to assert their order. */
  steps?: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const MINUTE_MS = 60_000;
const STARTED_AT = new Date("2026-10-01T09:00:00.000Z");
const SUBMITTED_AT = new Date(STARTED_AT.getTime() + 60 * MINUTE_MS);
const NOW = new Date(SUBMITTED_AT.getTime() + 11 * MINUTE_MS);

const SUBMITTED_ROW = {
  id: ASSESSMENT_ID,
  status: AssessmentStatus.Submitted,
  startedAt: STARTED_AT,
  submittedAt: SUBMITTED_AT,
  dueAt: SUBMITTED_AT,
};

const STOPPED_TAKE = {
  id: "take_1",
  status: AssessmentRecordingStatus.Ended,
  startedAt: STARTED_AT,
  endedAt: at(30),
  endReason: AssessmentRecordingEndReason.ShareStopped,
};

const LIVE_TAKE = {
  id: "take_2",
  status: AssessmentRecordingStatus.Recording,
  startedAt: at(40),
  endedAt: null,
  endReason: null,
};

const PENDING_SEGMENT = {
  id: "seg_pending",
  storageKey: "assessment-recordings/asm_1/take_2/screen/9.webm",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function at(minute: number): Date {
  return new Date(STARTED_AT.getTime() + minute * MINUTE_MS);
}

function respondTo({ takes, stamps = [], steps = [] }: FinalizeScenario) {
  return (query: RecordedQuery): unknown[] => {
    const params = toWhereParams(query);
    if (query.table === "assessment_recording_coverage") {
      return query.operation === RecordedOperation.Select ? [...stamps] : [];
    }
    if (query.table === "assessment_recording") {
      return query.operation === RecordedOperation.Update
        ? [{ ...LIVE_TAKE, ...query.set }]
        : [...takes];
    }
    if (query.table === "assessment_session_event") {
      return [{ at: at(10) }, { at: at(35) }];
    }
    if (query.table === "assessment_code_edit") {
      return [{ at: at(30) }, { at: at(40) }, { at: null }];
    }
    if (query.operation === RecordedOperation.Delete) {
      steps.push("delete-rows");
      return [];
    }
    if (params.includes(AssessmentRecordingSegmentStatus.Pending)) {
      return [PENDING_SEGMENT];
    }
    if (params.includes(AssessmentRecordingStream.Screen)) {
      return [
        { startedAt: at(0), endedAt: at(30) },
        { startedAt: at(40), endedAt: at(60) },
      ];
    }
    return [{ endedAt: at(60) }];
  };
}

function finalizeWith(scenario: FinalizeScenario) {
  const recording = createRecordingDatabase(respondTo(scenario));
  const result = finalizeAssessmentRecording({
    assessmentId: ASSESSMENT_ID,
    now: NOW,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("finalizeAssessmentRecording", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(SUBMITTED_ROW);
    sendAttemptCaptureScopeAppendedMock
      .mockReset()
      .mockResolvedValue(undefined);
    removeObjectsMock.mockReset().mockResolvedValue(undefined);
  });

  test("refuses while the upload window is still open", async () => {
    const early = finalizeAssessmentRecording({
      assessmentId: ASSESSMENT_ID,
      now: new Date(SUBMITTED_AT.getTime() + 5 * MINUTE_MS),
      database: createRecordingDatabase(() => []).database,
    });

    await expect(early).rejects.toBeInstanceOf(
      AssessmentRecordingUploadWindowOpenError,
    );
  });

  test("refuses a deleted assessment", async () => {
    findAssessmentByIdMock.mockResolvedValue(null);

    await expect(finalizeWith({ takes: [] }).result).rejects.toBeInstanceOf(
      AssessmentNotFoundError,
    );
  });

  test("does nothing for an attempt that never recorded", async () => {
    const { result, queries } = finalizeWith({ takes: [] });

    await expect(result).resolves.toEqual({
      closedTakeCount: 0,
      droppedSegmentCount: 0,
      coverageRatio: 0,
    });
    expect(
      queries().some((query) => query.operation === RecordedOperation.Insert),
    ).toBe(false);
  });

  test("closes a live take at its last segment with the upload window reason", async () => {
    const { result, queries } = finalizeWith({
      takes: [STOPPED_TAKE, LIVE_TAKE],
    });

    await expect(result).resolves.toMatchObject({ closedTakeCount: 1 });
    const closed = queries().find(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(closed?.set).toEqual({
      status: AssessmentRecordingStatus.Ended,
      endedAt: at(60),
      endReason: AssessmentRecordingEndReason.UploadWindowClosed,
    });
  });

  test("removes pending objects before deleting their rows", async () => {
    const steps: string[] = [];
    removeObjectsMock.mockImplementation(async () => {
      steps.push("remove-objects");
    });

    const { result } = finalizeWith({
      takes: [STOPPED_TAKE, LIVE_TAKE],
      steps,
    });

    await expect(result).resolves.toMatchObject({ droppedSegmentCount: 1 });
    expect(removeObjectsMock).toHaveBeenCalledWith([
      PENDING_SEGMENT.storageKey,
    ]);
    expect(steps).toEqual(["remove-objects", "delete-rows"]);
  });

  test("stamps the screen's coverage and each gap's reason", async () => {
    const { result, queries } = finalizeWith({
      takes: [STOPPED_TAKE, LIVE_TAKE],
    });

    await expect(result).resolves.toMatchObject({ coverageRatio: 50 / 60 });
    const stamp = queries().find(
      (query) => query.operation === RecordedOperation.Insert,
    );
    expect(stamp?.values).toEqual([
      {
        assessmentId: ASSESSMENT_ID,
        kind: AssessmentRecordingKind.WorkSession,
        windowStartedAt: STARTED_AT,
        windowEndedAt: SUBMITTED_AT,
        coveredMs: 50 * MINUTE_MS,
        coverageRatio: 50 / 60,
        gaps: [
          {
            startedAt: at(30).toISOString(),
            endedAt: at(40).toISOString(),
            reason: RecordingGapReason.ShareStopped,
          },
        ],
        unrecordedPromptCount: 1,
        unrecordedEditCount: 1,
        finalizedAt: NOW,
      },
    ]);
    expect(stamp?.values[0]).not.toHaveProperty("footageDeletedAt");
    expect(sendAttemptCaptureScopeAppendedMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        scopeKind: CaptureScopeKind.Assessment,
      }),
    );
  });

  test("leaves a stamp alone once retention has deleted its footage", async () => {
    const { result, queries } = finalizeWith({
      takes: [STOPPED_TAKE],
      stamps: [{ coverageRatio: 0.9, footageDeletedAt: NOW }],
    });

    await expect(result).resolves.toEqual({
      closedTakeCount: 0,
      droppedSegmentCount: 0,
      coverageRatio: 0.9,
    });
    expect(
      queries().every((query) => query.operation === RecordedOperation.Select),
    ).toBe(true);
    expect(sendAttemptCaptureScopeAppendedMock).not.toHaveBeenCalled();
  });
});
