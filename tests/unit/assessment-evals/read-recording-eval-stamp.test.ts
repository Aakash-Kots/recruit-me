import { beforeEach, describe, expect, test, vi } from "vitest";
import { RECORDING_OBSERVATION_MIN_COVERAGE } from "@/lib/constants/recording-observations";
import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { AssessmentRecordingConsentVersion } from "@/lib/enums/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { assessment } from "@/server/db/schema";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { fakeCopilotDatabase } from "../copilot/_fake-copilot-database";

const { findRecordingCoverageStamp } = vi.hoisted(() => ({
  findRecordingCoverageStamp: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findRecordingCoverageStamp,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingSettingsRow = {
  screenRecordingRequired: boolean;
  recordingConsentVersion: AssessmentRecordingConsentVersion | null;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asmt_1";

const RECORDED_ROW: RecordingSettingsRow = {
  screenRecordingRequired: true,
  recordingConsentVersion: AssessmentRecordingConsentVersion.V2,
};

const GOOD_STAMP = {
  coverageRatio: 0.9,
  footageDeletedAt: null,
};

/** Read the stamp against one staged assessment row, or none. */
function readStamp(row: RecordingSettingsRow | null) {
  const { database } = fakeCopilotDatabase(
    new Map([[assessment, row === null ? [] : [row]]]),
  );
  return readRecordingEvalStamp({ assessmentId: ASSESSMENT_ID, database });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRecordingEvalStamp", () => {
  beforeEach(() => {
    findRecordingCoverageStamp.mockReset();
  });

  test("settles an unrecorded attempt at once without reading the stamp", async () => {
    await expect(
      readStamp({ ...RECORDED_ROW, screenRecordingRequired: false }),
    ).resolves.toEqual({
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.NoRecording,
    });
    expect(findRecordingCoverageStamp).not.toHaveBeenCalled();
  });

  test.each<[string, AssessmentRecordingConsentVersion | null]>([
    ["no consent", null],
    ["V1 consent", AssessmentRecordingConsentVersion.V1],
  ])(
    "settles %s as predating analysis",
    async (_label, recordingConsentVersion) => {
      await expect(
        readStamp({ ...RECORDED_ROW, recordingConsentVersion }),
      ).resolves.toEqual({
        isStamped: true,
        settleReason:
          AssessmentEvalSettleReason.RecordingConsentPredatesAnalysis,
      });
      expect(findRecordingCoverageStamp).not.toHaveBeenCalled();
    },
  );

  test("is unstamped until the recording is finalized", async () => {
    findRecordingCoverageStamp.mockResolvedValue(null);
    await expect(readStamp(RECORDED_ROW)).resolves.toEqual({
      isStamped: false,
      settleReason: null,
    });
  });

  test("settles deleted footage and low coverage", async () => {
    findRecordingCoverageStamp.mockResolvedValueOnce({
      ...GOOD_STAMP,
      footageDeletedAt: new Date(Date.UTC(2026, 9, 1)),
    });
    await expect(readStamp(RECORDED_ROW)).resolves.toEqual({
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.FootageDeleted,
    });

    findRecordingCoverageStamp.mockResolvedValueOnce({
      ...GOOD_STAMP,
      coverageRatio: RECORDING_OBSERVATION_MIN_COVERAGE - 0.01,
    });
    await expect(readStamp(RECORDED_ROW)).resolves.toEqual({
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.LowRecordingCoverage,
    });
  });

  test("is judgeable once a covered recording is stamped", async () => {
    findRecordingCoverageStamp.mockResolvedValue(GOOD_STAMP);
    await expect(readStamp(RECORDED_ROW)).resolves.toEqual({
      isStamped: true,
      settleReason: null,
    });
  });

  test("throws when the assessment is missing", async () => {
    await expect(readStamp(null)).rejects.toBeInstanceOf(
      AssessmentNotFoundError,
    );
  });
});
