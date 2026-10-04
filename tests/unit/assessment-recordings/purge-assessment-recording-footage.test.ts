import { beforeEach, describe, expect, test, vi } from "vitest";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { purgeAssessmentRecordingFootage } from "@/server/services/assessment-recordings/purge-assessment-recording-footage";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

const {
  finalizeAssessmentRecordingMock,
  listObjectPathsMock,
  removeObjectsMock,
  sendAttemptCaptureScopeAppendedMock,
} = vi.hoisted(() => ({
  finalizeAssessmentRecordingMock: vi.fn(),
  listObjectPathsMock: vi.fn(),
  removeObjectsMock: vi.fn(),
  sendAttemptCaptureScopeAppendedMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/assessment-recordings/finalize-assessment-recording",
  () => ({ finalizeAssessmentRecording: finalizeAssessmentRecordingMock }),
);
vi.mock("@/server/storage", () => ({
  listObjectPaths: listObjectPathsMock,
  removeObjects: removeObjectsMock,
}));
vi.mock(
  "@/server/services/capture/send-attempt-capture-scope-appended",
  () => ({
    sendAttemptCaptureScopeAppended: sendAttemptCaptureScopeAppendedMock,
  }),
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const NOW = new Date("2027-04-01T03:00:00.000Z");
const OBJECT_PATHS = [
  "assessment-recordings/asm_1/take_1/screen/0.webm",
  "assessment-recordings/asm_1/take_1/camera/0.webm",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function purgeWith(stamps: readonly Record<string, unknown>[]) {
  const recording = createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Select &&
    query.table === "assessment_recording_coverage"
      ? [...stamps]
      : [],
  );
  const result = purgeAssessmentRecordingFootage({
    assessmentId: ASSESSMENT_ID,
    now: NOW,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("purgeAssessmentRecordingFootage", () => {
  beforeEach(() => {
    finalizeAssessmentRecordingMock.mockReset().mockResolvedValue({});
    listObjectPathsMock.mockReset().mockResolvedValue(OBJECT_PATHS);
    removeObjectsMock.mockReset().mockResolvedValue(undefined);
    sendAttemptCaptureScopeAppendedMock
      .mockReset()
      .mockResolvedValue(undefined);
  });

  test("stamps an attempt that was never finalized before deleting its footage", async () => {
    const { result } = purgeWith([]);

    await expect(result).resolves.toEqual({ removedObjectCount: 2 });
    expect(finalizeAssessmentRecordingMock).toHaveBeenCalledWith(
      expect.objectContaining({ assessmentId: ASSESSMENT_ID, now: NOW }),
    );
  });

  test("deletes every object in the folder, the segment rows, and marks the stamp", async () => {
    const { result, queries } = purgeWith([{ footageDeletedAt: null }]);

    await result;
    expect(finalizeAssessmentRecordingMock).not.toHaveBeenCalled();
    expect(listObjectPathsMock).toHaveBeenCalledWith(
      `assessment-recordings/${ASSESSMENT_ID}`,
    );
    expect(removeObjectsMock).toHaveBeenCalledWith(OBJECT_PATHS);
    const writes = queries().filter(
      (query) => query.operation !== RecordedOperation.Select,
    );
    expect(writes.map((query) => [query.operation, query.table])).toEqual([
      [RecordedOperation.Delete, "assessment_recording_segment"],
      [RecordedOperation.Update, "assessment_recording_coverage"],
    ]);
    expect(writes[1]?.set).toEqual({ footageDeletedAt: NOW });
    expect(
      sendAttemptCaptureScopeAppendedMock.mock.calls.map(
        ([input]) => input.scopeKind,
      ),
    ).toEqual([CaptureScopeKind.Assessment, CaptureScopeKind.FollowUp]);
  });

  test("does nothing once the footage is already deleted", async () => {
    const { result, queries } = purgeWith([{ footageDeletedAt: NOW }]);

    await expect(result).resolves.toEqual({ removedObjectCount: 0 });
    expect(listObjectPathsMock).not.toHaveBeenCalled();
    expect(queries()).toHaveLength(1);
    expect(sendAttemptCaptureScopeAppendedMock).not.toHaveBeenCalled();
  });
});
