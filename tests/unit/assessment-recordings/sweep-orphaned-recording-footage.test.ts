import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE } from "@/lib/constants/assessment-recordings";
import { sweepOrphanedRecordingFootage } from "@/server/services/assessment-recordings/sweep-orphaned-recording-footage";
import { createRecordingDatabase } from "../_recording-database";

const { listObjectFoldersMock, listObjectPathsMock, removeObjectsMock } =
  vi.hoisted(() => ({
    listObjectFoldersMock: vi.fn(),
    listObjectPathsMock: vi.fn(),
    removeObjectsMock: vi.fn(),
  }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({
  listObjectFolders: listObjectFoldersMock,
  listObjectPaths: listObjectPathsMock,
  removeObjects: removeObjectsMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FOLDER_PAGE_SIZE = 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function idsFrom(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}_${index}`);
}

function sweepWith(existingIds: readonly string[]) {
  const { database } = createRecordingDatabase(() =>
    existingIds.map((id) => ({ id })),
  );
  return sweepOrphanedRecordingFootage({ database });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sweepOrphanedRecordingFootage", () => {
  beforeEach(() => {
    listObjectFoldersMock.mockReset().mockResolvedValue([]);
    listObjectPathsMock
      .mockReset()
      .mockImplementation(async (prefix: string) => [`${prefix}/take/screen/0.webm`]);
    removeObjectsMock.mockReset().mockResolvedValue(undefined);
  });

  test("deletes only folders whose assessment is gone", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(["asm_live", "asm_gone"]);

    await expect(sweepWith(["asm_live"])).resolves.toEqual({
      orphanedAssessmentCount: 1,
      removedObjectCount: 1,
    });
    expect(listObjectPathsMock).toHaveBeenCalledExactlyOnceWith(
      "assessment-recordings/asm_gone",
    );
    expect(removeObjectsMock).toHaveBeenCalledWith([
      "assessment-recordings/asm_gone/take/screen/0.webm",
    ]);
  });

  test("stops at one batch of orphans per run", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(
      idsFrom("asm_gone", ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE + 10),
    );

    await expect(sweepWith([])).resolves.toMatchObject({
      orphanedAssessmentCount: ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE,
    });
  });

  test("pages past a full page of live folders to reach the orphans", async () => {
    const livePage = idsFrom("asm_live", FOLDER_PAGE_SIZE);
    listObjectFoldersMock
      .mockResolvedValueOnce(livePage)
      .mockResolvedValueOnce(["asm_gone"]);

    await expect(sweepWith(livePage)).resolves.toMatchObject({
      orphanedAssessmentCount: 1,
    });
    expect(listObjectFoldersMock).toHaveBeenLastCalledWith(
      "assessment-recordings",
      { limit: FOLDER_PAGE_SIZE, offset: FOLDER_PAGE_SIZE },
    );
  });

  test("removes nothing when every folder has its assessment", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(["asm_live"]);

    await expect(sweepWith(["asm_live"])).resolves.toEqual({
      orphanedAssessmentCount: 0,
      removedObjectCount: 0,
    });
    expect(removeObjectsMock).not.toHaveBeenCalled();
  });
});
