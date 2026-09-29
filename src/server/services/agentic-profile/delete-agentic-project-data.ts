import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { buildAgenticSessionStoragePrefix } from "@/lib/helpers/agentic-profile/build-agentic-transcript-storage-key";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agenticCaptureProject,
  agenticCaptureSession,
} from "@/server/db/schema";
import { listObjectPaths, removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteAgenticProjectDataInput = {
  candidateProfileId: string;
  projectId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Storage goes before the rows: a failed removal leaves the rows for a retry,
// where the reverse would orphan objects no page can show. The project row
// stays, so an excluded project keeps refusing the CLI.
/** Delete every captured session of one of a candidate's projects, objects first, then rows. */
export async function deleteAgenticProjectData({
  candidateProfileId,
  projectId,
  database = db,
}: DeleteAgenticProjectDataInput): Promise<void> {
  const [owned] = await database
    .select({ id: agenticCaptureProject.id })
    .from(agenticCaptureProject)
    .where(
      and(
        eq(agenticCaptureProject.id, projectId),
        eq(agenticCaptureProject.candidateProfileId, candidateProfileId),
      ),
    )
    .limit(1);
  if (!owned) throw new NotFoundError("Project not found");

  const projectSessions = and(
    eq(agenticCaptureSession.projectId, projectId),
    eq(agenticCaptureSession.candidateProfileId, candidateProfileId),
  );
  const sessions = await database
    .select({ id: agenticCaptureSession.id })
    .from(agenticCaptureSession)
    .where(projectSessions);

  const objectPathsBySession = await Promise.all(
    sessions.map((session) =>
      listObjectPaths(
        buildAgenticSessionStoragePrefix({
          candidateProfileId,
          sessionId: session.id,
        }),
      ),
    ),
  );
  await removeObjects(objectPathsBySession.flat());

  await database.delete(agenticCaptureSession).where(projectSessions);
}
