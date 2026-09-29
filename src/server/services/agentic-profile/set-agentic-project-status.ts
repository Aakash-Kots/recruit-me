import { and, eq } from "drizzle-orm";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { NotFoundError } from "@/lib/errors/common";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureProject } from "@/server/db/schema";
import { deleteAgenticProjectData } from "@/server/services/agentic-profile/delete-agentic-project-data";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetAgenticProjectStatusInput = {
  candidateProfileId: string;
  projectId: string;
  status: AgenticCaptureProjectStatus;
  receivedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Status flips before the delete so a racing upload is already refused, and excluding
// again always re-runs the delete, so a failed one is retried the same way.
/** Keep, review or exclude one of a candidate's captured projects; excluding deletes its data. */
export async function setAgenticProjectStatus({
  candidateProfileId,
  projectId,
  status,
  receivedAt,
  database = db,
}: SetAgenticProjectStatusInput): Promise<void> {
  const [owned] = await database
    .select({ status: agenticCaptureProject.status })
    .from(agenticCaptureProject)
    .where(
      and(
        eq(agenticCaptureProject.id, projectId),
        eq(agenticCaptureProject.candidateProfileId, candidateProfileId),
      ),
    )
    .limit(1);
  if (!owned) throw new NotFoundError("Project not found");

  if (owned.status !== status) {
    await database
      .update(agenticCaptureProject)
      .set({ status, statusChangedAt: receivedAt })
      .where(eq(agenticCaptureProject.id, projectId));
  }

  if (status === AgenticCaptureProjectStatus.Excluded) {
    await deleteAgenticProjectData({ candidateProfileId, projectId, database });
  }
}
