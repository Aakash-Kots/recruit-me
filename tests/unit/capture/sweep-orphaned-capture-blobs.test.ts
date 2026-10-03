import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_BLOB_SWEEP_BATCH_SIZE } from "@/lib/constants/capture";
import { sweepOrphanedCaptureBlobs } from "@/server/services/capture/sweep-orphaned-capture-blobs";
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
  return sweepOrphanedCaptureBlobs({ database });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sweepOrphanedCaptureBlobs", () => {
  beforeEach(() => {
    listObjectFoldersMock.mockReset().mockResolvedValue([]);
    listObjectPathsMock
      .mockReset()
      .mockImplementation(async (prefix: string) => [
        `${prefix}/stream_1/event_1`,
      ]);
    removeObjectsMock.mockReset().mockResolvedValue(undefined);
  });

  test("deletes only folders whose scope is gone", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(["scope_live", "scope_gone"]);

    await expect(sweepWith(["scope_live"])).resolves.toEqual({
      orphanedScopeCount: 1,
      removedObjectCount: 1,
    });
    expect(listObjectPathsMock).toHaveBeenCalledExactlyOnceWith(
      "capture/scope_gone",
    );
    expect(removeObjectsMock).toHaveBeenCalledWith([
      "capture/scope_gone/stream_1/event_1",
    ]);
  });

  test("stops at one batch of orphans per run", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(
      idsFrom("scope_gone", CAPTURE_BLOB_SWEEP_BATCH_SIZE + 10),
    );

    await expect(sweepWith([])).resolves.toMatchObject({
      orphanedScopeCount: CAPTURE_BLOB_SWEEP_BATCH_SIZE,
    });
  });

  test("pages past a full page of live folders to reach the orphans", async () => {
    const livePage = idsFrom("scope_live", FOLDER_PAGE_SIZE);
    listObjectFoldersMock
      .mockResolvedValueOnce(livePage)
      .mockResolvedValueOnce(["scope_gone"]);

    await expect(sweepWith(livePage)).resolves.toMatchObject({
      orphanedScopeCount: 1,
    });
    expect(listObjectFoldersMock).toHaveBeenLastCalledWith("capture", {
      limit: FOLDER_PAGE_SIZE,
      offset: FOLDER_PAGE_SIZE,
    });
  });

  test("removes nothing when every folder has its scope", async () => {
    listObjectFoldersMock.mockResolvedValueOnce(["scope_live"]);

    await expect(sweepWith(["scope_live"])).resolves.toEqual({
      orphanedScopeCount: 0,
      removedObjectCount: 0,
    });
    expect(removeObjectsMock).not.toHaveBeenCalled();
  });
});
