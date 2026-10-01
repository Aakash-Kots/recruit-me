import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentRecordingKind,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { AssessmentEnvironment, AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentRecordingSegmentRejectedError } from "@/lib/errors/assessment-recordings";
import { createSegmentUpload } from "@/server/services/assessment-recordings/create-segment-upload";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

const {
  findRecordingForCandidateMock,
  assertRecordingUploadWindowMock,
  createSignedUploadUrlMock,
} = vi.hoisted(() => ({
  findRecordingForCandidateMock: vi.fn(),
  assertRecordingUploadWindowMock: vi.fn(),
  createSignedUploadUrlMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/assessment-recordings/helpers",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/server/services/assessment-recordings/helpers")
    >()),
    findRecordingForCandidate: findRecordingForCandidateMock,
    assertRecordingUploadWindow: assertRecordingUploadWindowMock,
  }),
);
vi.mock("@/server/storage", () => ({
  createSignedUploadUrl: createSignedUploadUrlMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UploadInput = {
  assessmentKind: AssessmentKind;
  recordingKind: AssessmentRecordingKind;
  stream: AssessmentRecordingStream;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const RECORDING_ID = "rec_1";
const UPLOAD_URL = "https://storage.test/upload";
const STARTED_AT = new Date("2026-10-01T09:00:00.000Z");
const ENDED_AT = new Date("2026-10-01T09:00:30.000Z");

const ENVIRONMENT_BY_KIND: Record<
  AssessmentKind,
  AssessmentEnvironment | null
> = {
  [AssessmentKind.Code]: AssessmentEnvironment.OwnHarness,
  [AssessmentKind.Simulation]: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respond(query: RecordedQuery): unknown[] {
  return query.operation === RecordedOperation.Insert ? [{ id: "seg_1" }] : [];
}

function upload({ assessmentKind, recordingKind, stream }: UploadInput) {
  findRecordingForCandidateMock.mockResolvedValue({
    assessment: {
      id: ASSESSMENT_ID,
      kind: assessmentKind,
      environment: ENVIRONMENT_BY_KIND[assessmentKind],
    },
    recording: { id: RECORDING_ID, kind: recordingKind },
  });
  const { database } = createRecordingDatabase(respond);
  return createSegmentUpload({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    recordingId: RECORDING_ID,
    stream,
    ordinal: 0,
    mimeType: "video/webm;codecs=vp9,opus",
    startedAt: STARTED_AT,
    endedAt: ENDED_AT,
    byteSize: 1024,
    now: ENDED_AT,
    database,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createSegmentUpload streams by assessment kind", () => {
  beforeEach(() => {
    findRecordingForCandidateMock.mockReset();
    assertRecordingUploadWindowMock.mockReset().mockResolvedValue(undefined);
    createSignedUploadUrlMock
      .mockReset()
      .mockResolvedValue({ uploadUrl: UPLOAD_URL });
  });

  test("refuses a camera segment on a coding task's work session", async () => {
    await expect(
      upload({
        assessmentKind: AssessmentKind.Code,
        recordingKind: AssessmentRecordingKind.WorkSession,
        stream: AssessmentRecordingStream.Camera,
      }),
    ).rejects.toBeInstanceOf(AssessmentRecordingSegmentRejectedError);
    expect(createSignedUploadUrlMock).not.toHaveBeenCalled();
  });

  test("accepts a camera segment on a simulation's work session", async () => {
    await expect(
      upload({
        assessmentKind: AssessmentKind.Simulation,
        recordingKind: AssessmentRecordingKind.WorkSession,
        stream: AssessmentRecordingStream.Camera,
      }),
    ).resolves.toEqual({ segmentId: "seg_1", uploadUrl: UPLOAD_URL });
  });

  test("accepts a screen segment on a coding task's work session", async () => {
    await expect(
      upload({
        assessmentKind: AssessmentKind.Code,
        recordingKind: AssessmentRecordingKind.WorkSession,
        stream: AssessmentRecordingStream.Screen,
      }),
    ).resolves.toEqual({ segmentId: "seg_1", uploadUrl: UPLOAD_URL });
  });

  test("leaves a coding task's follow-up free to record its camera", async () => {
    await expect(
      upload({
        assessmentKind: AssessmentKind.Code,
        recordingKind: AssessmentRecordingKind.FollowUp,
        stream: AssessmentRecordingStream.Camera,
      }),
    ).resolves.toEqual({ segmentId: "seg_1", uploadUrl: UPLOAD_URL });
  });
});
