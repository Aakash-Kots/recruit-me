import { inArray } from "drizzle-orm";
import {
  CAPTURE_BLOB_SWEEP_BATCH_SIZE,
  CAPTURE_STORAGE_PREFIX,
} from "@/lib/constants/capture";
import type { SweptOrphanedCaptureBlobs } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope } from "@/server/db/schema";
import {
  listObjectFolders,
  listObjectPaths,
  removeObjects,
} from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SweepOrphanedCaptureBlobsInput = {
  database?: DbOrTransaction;
};

type FindOrphanedScopeIdsInput = {
  offset: number;
  found: readonly string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FOLDER_PAGE_SIZE = 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Folders are only listed here and removed after, so the pages never shift
// under the walk.
async function findOrphanedScopeIds({
  offset,
  found,
  database,
}: FindOrphanedScopeIdsInput): Promise<string[]> {
  const folders = await listObjectFolders(CAPTURE_STORAGE_PREFIX, {
    limit: FOLDER_PAGE_SIZE,
    offset,
  });
  if (folders.length === 0) return [...found];

  const existing = await database
    .select({ id: captureScope.id })
    .from(captureScope)
    .where(inArray(captureScope.id, folders));
  const existingIds = new Set(existing.map((row) => row.id));
  const orphaned = [
    ...found,
    ...folders.filter((folder) => !existingIds.has(folder)),
  ];

  if (
    orphaned.length >= CAPTURE_BLOB_SWEEP_BATCH_SIZE ||
    folders.length < FOLDER_PAGE_SIZE
  ) {
    return orphaned.slice(0, CAPTURE_BLOB_SWEEP_BATCH_SIZE);
  }
  return findOrphanedScopeIds({
    offset: offset + folders.length,
    found: orphaned,
    database,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deleting an attempt, or the workspace above it, cascades its scope away but
// cannot reach storage, so the blobs left behind are found by their folder name.
// It reads the primary so a just-opened scope never looks missing.
/** Delete capture blob folders whose scope no longer exists, one batch per run. */
export async function sweepOrphanedCaptureBlobs({
  database = db,
}: SweepOrphanedCaptureBlobsInput = {}): Promise<SweptOrphanedCaptureBlobs> {
  const orphanedIds = await findOrphanedScopeIds({
    offset: 0,
    found: [],
    database,
  });

  const removedCounts = await Promise.all(
    orphanedIds.map(async (scopeId) => {
      const objectPaths = await listObjectPaths(
        `${CAPTURE_STORAGE_PREFIX}/${scopeId}`,
      );
      await removeObjects(objectPaths);
      return objectPaths.length;
    }),
  );

  return {
    orphanedScopeCount: orphanedIds.length,
    removedObjectCount: removedCounts.reduce(
      (total, count) => total + count,
      0,
    ),
  };
}
