import { inArray } from "drizzle-orm";
import {
  ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE,
  ASSESSMENT_RECORDING_STORAGE_PREFIX,
} from "@/lib/constants/assessment-recordings";
import type { SweptOrphanedRecordingFootage } from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import {
  listObjectFolders,
  listObjectPaths,
  removeObjects,
} from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SweepOrphanedRecordingFootageInput = {
  database?: DbOrTransaction;
};

type FindOrphanedAssessmentIdsInput = {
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
async function findOrphanedAssessmentIds({
  offset,
  found,
  database,
}: FindOrphanedAssessmentIdsInput): Promise<string[]> {
  const folders = await listObjectFolders(ASSESSMENT_RECORDING_STORAGE_PREFIX, {
    limit: FOLDER_PAGE_SIZE,
    offset,
  });
  if (folders.length === 0) return [...found];

  const existing = await database
    .select({ id: assessment.id })
    .from(assessment)
    .where(inArray(assessment.id, folders));
  const existingIds = new Set(existing.map((row) => row.id));
  const orphaned = [
    ...found,
    ...folders.filter((folder) => !existingIds.has(folder)),
  ];

  if (
    orphaned.length >= ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE ||
    folders.length < FOLDER_PAGE_SIZE
  ) {
    return orphaned.slice(0, ASSESSMENT_RECORDING_ORPHAN_SWEEP_BATCH_SIZE);
  }
  return findOrphanedAssessmentIds({
    offset: offset + folders.length,
    found: orphaned,
    database,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deleting an assessment, or the workspace above it, cascades its rows away but
// cannot reach storage, so the footage left behind is found by its folder name.
// It reads the primary so a just-created assessment never looks missing.
/** Delete recording folders whose assessment no longer exists, one batch per run. */
export async function sweepOrphanedRecordingFootage({
  database = db,
}: SweepOrphanedRecordingFootageInput = {}): Promise<SweptOrphanedRecordingFootage> {
  const orphanedIds = await findOrphanedAssessmentIds({
    offset: 0,
    found: [],
    database,
  });

  const removedCounts = await Promise.all(
    orphanedIds.map(async (assessmentId) => {
      const objectPaths = await listObjectPaths(
        `${ASSESSMENT_RECORDING_STORAGE_PREFIX}/${assessmentId}`,
      );
      await removeObjects(objectPaths);
      return objectPaths.length;
    }),
  );

  return {
    orphanedAssessmentCount: orphanedIds.length,
    removedObjectCount: removedCounts.reduce((total, count) => total + count, 0),
  };
}
