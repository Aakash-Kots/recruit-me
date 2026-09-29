import { eq } from "drizzle-orm";
import { AGENTIC_TRANSCRIPT_STORAGE_PREFIX } from "@/lib/constants/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agenticCaptureDevice,
  agenticCaptureProject,
  agenticCaptureSession,
} from "@/server/db/schema";
import { listObjectPaths, removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteAllAgenticDataInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Devices go first so nothing uploads into the folder while it is emptied; a
// missing device row is refused exactly like a revoked one. Then storage before
// the project and session rows, so a failed removal leaves them for a retry.
/** Delete everything captured for a candidate: every device, every stored transcript, every project and session. */
export async function deleteAllAgenticData({
  candidateProfileId,
  database = db,
}: DeleteAllAgenticDataInput): Promise<void> {
  await database
    .delete(agenticCaptureDevice)
    .where(eq(agenticCaptureDevice.candidateProfileId, candidateProfileId));

  const objectPaths = await listObjectPaths(
    `${AGENTIC_TRANSCRIPT_STORAGE_PREFIX}/${candidateProfileId}`,
  );
  await removeObjects(objectPaths);

  await database.transaction(async (transaction) => {
    await transaction
      .delete(agenticCaptureSession)
      .where(eq(agenticCaptureSession.candidateProfileId, candidateProfileId));
    await transaction
      .delete(agenticCaptureProject)
      .where(eq(agenticCaptureProject.candidateProfileId, candidateProfileId));
  });
}
