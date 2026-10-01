import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type { SimulationExercise } from "@/lib/schemas";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { setRoleAssessmentStatus } from "@/server/services/roles/set-role-assessment-status";
import { updateRoleAssessmentContent } from "@/server/services/roles/update-role-assessment-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PublishRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  title: string;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  /** A simulation's scenario; undefined keeps the saved one. */
  exercises?: SimulationExercise[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction, so what goes live is the text on the author's screen: a
// status flip alone would publish whatever was last saved.
/** Save a role assessment's content and make it active in one step. */
export async function publishRoleAssessment({
  database = db,
  ...input
}: PublishRoleAssessmentServiceInput): Promise<SavedRoleAssessmentContent> {
  return database.transaction(async (transaction) => {
    const saved = await updateRoleAssessmentContent({ ...input, database: transaction });
    const roleAssessment = await setRoleAssessmentStatus({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      roleAssessmentId: input.roleAssessmentId,
      status: RoleAssessmentStatus.Active,
      database: transaction,
    });
    return { roleAssessment, body: saved.body };
  });
}
