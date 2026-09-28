import { eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { WorkbenchView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment } from "@/server/db/schema";
import {
  findAssessmentForCandidate,
  findAssessmentRepository,
  toAssessmentRepositoryView,
} from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadWorkbenchInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deliberately smaller than the candidate detail: the workbench chrome needs a
// title, the gate fields, and the repository link, and nothing else.
/** What the workbench layout renders around the panes. */
export async function loadWorkbench({
  userId,
  assessmentId,
  database = dbRead,
}: LoadWorkbenchInput): Promise<WorkbenchView> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const [brief] = await database
    .select({ title: roleAssessment.title })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, row.roleAssessmentId))
    .limit(1);

  const repository = await findAssessmentRepository({ assessmentId, database });

  return {
    assessmentId: row.id,
    briefTitle: brief?.title ?? "",
    status: toAssessmentStatus(row.status),
    environment: toAssessmentEnvironment(row.environment),
    repository: repository ? toAssessmentRepositoryView(repository) : null,
  };
}
