import { beforeEach, describe, expect, test, vi } from "vitest";
import { FOLLOW_UP_FINAL_DIFF_CONTENT_TYPE } from "@/lib/constants/assessment-follow-ups";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import {
  createRecordingDatabase,
  RecordedOperation,
} from "../_recording-database";

const {
  findFollowUpByAssessmentIdMock,
  findLiveSandboxMock,
  requestDaemonFinalDiffMock,
  resumePausedSandboxMock,
  uploadObjectMock,
} = vi.hoisted(() => ({
  findFollowUpByAssessmentIdMock: vi.fn(),
  findLiveSandboxMock: vi.fn(),
  requestDaemonFinalDiffMock: vi.fn(),
  resumePausedSandboxMock: vi.fn(),
  uploadObjectMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({ uploadObject: uploadObjectMock }));
vi.mock(
  "@/server/services/assessment-follow-ups/helpers",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    findFollowUpByAssessmentId: findFollowUpByAssessmentIdMock,
  }),
);
vi.mock("@/server/services/workbench/helpers", () => ({
  findLiveSandbox: findLiveSandboxMock,
  requestDaemonFinalDiff: requestDaemonFinalDiffMock,
}));
vi.mock("@/server/services/workbench/launch-sandbox", () => ({
  resumePausedSandbox: resumePausedSandboxMock,
}));

const { captureFollowUpFinalDiff } = await import(
  "@/server/services/assessment-follow-ups/capture-follow-up-final-diff"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const EXPECTED_KEY = "assessment-follow-ups/asm_1/fu_1/final.diff";
const PATCH = "diff --git a/app.ts b/app.ts\n";

const OPEN_FOLLOW_UP = { id: "fu_1", finalDiffStorageKey: null };

const RUNNING_SANDBOX = {
  id: "sbx_1",
  status: WorkbenchSandboxStatus.Running,
  daemonUrl: "https://daemon.example",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("captureFollowUpFinalDiff", () => {
  beforeEach(() => {
    findFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(OPEN_FOLLOW_UP);
    findLiveSandboxMock.mockReset().mockResolvedValue(RUNNING_SANDBOX);
    requestDaemonFinalDiffMock
      .mockReset()
      .mockResolvedValue({ patch: PATCH, truncated: false });
    resumePausedSandboxMock
      .mockReset()
      .mockResolvedValue({ daemonUrl: "https://resumed.example" });
    uploadObjectMock
      .mockReset()
      .mockImplementation(async ({ key }: { key: string }) => key);
  });

  test("uploads the patch and stamps its key on the follow-up", async () => {
    const { database, queries } = createRecordingDatabase(() => []);

    const key = await captureFollowUpFinalDiff({
      assessmentId: ASSESSMENT_ID,
      database,
    });

    expect(key).toBe(EXPECTED_KEY);
    expect(findLiveSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({ assessmentId: "asm_1" }),
    );
    expect(uploadObjectMock).toHaveBeenCalledWith({
      key: EXPECTED_KEY,
      body: new TextEncoder().encode(PATCH),
      contentType: FOLLOW_UP_FINAL_DIFF_CONTENT_TYPE,
    });
    const [update] = queries().filter(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(update?.set).toEqual({ finalDiffStorageKey: EXPECTED_KEY });
  });

  test("a follow-up that already has its diff is left alone", async () => {
    findFollowUpByAssessmentIdMock.mockResolvedValue({
      ...OPEN_FOLLOW_UP,
      finalDiffStorageKey: EXPECTED_KEY,
    });
    const { database } = createRecordingDatabase(() => []);

    await expect(
      captureFollowUpFinalDiff({ assessmentId: ASSESSMENT_ID, database }),
    ).resolves.toBe(EXPECTED_KEY);
    expect(requestDaemonFinalDiffMock).not.toHaveBeenCalled();
    expect(uploadObjectMock).not.toHaveBeenCalled();
  });

  test("no live follow-up box means nothing to capture", async () => {
    findLiveSandboxMock.mockResolvedValue(null);
    const { database, queries } = createRecordingDatabase(() => []);

    await expect(
      captureFollowUpFinalDiff({ assessmentId: ASSESSMENT_ID, database }),
    ).resolves.toBeNull();
    expect(uploadObjectMock).not.toHaveBeenCalled();
    expect(queries()).toEqual([]);
  });

  test("a box still being created is skipped", async () => {
    findLiveSandboxMock.mockResolvedValue({
      ...RUNNING_SANDBOX,
      status: WorkbenchSandboxStatus.Creating,
    });
    const { database } = createRecordingDatabase(() => []);

    await expect(
      captureFollowUpFinalDiff({ assessmentId: ASSESSMENT_ID, database }),
    ).resolves.toBeNull();
    expect(requestDaemonFinalDiffMock).not.toHaveBeenCalled();
  });

  test("a paused box is woken and read at its resumed address", async () => {
    findLiveSandboxMock.mockResolvedValue({
      ...RUNNING_SANDBOX,
      status: WorkbenchSandboxStatus.Paused,
    });
    const { database } = createRecordingDatabase(() => []);

    await captureFollowUpFinalDiff({ assessmentId: ASSESSMENT_ID, database });

    expect(resumePausedSandboxMock).toHaveBeenCalled();
    expect(requestDaemonFinalDiffMock).toHaveBeenCalledWith(
      expect.objectContaining({ daemonUrl: "https://resumed.example" }),
    );
  });
});
