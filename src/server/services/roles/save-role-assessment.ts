import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { toRoleAssessmentColumns } from "@/server/services/roles/helpers";
import { setRoleAssessmentStatus } from "@/server/services/roles/set-role-assessment-status";
import { updateRoleAssessment } from "@/server/services/roles/update-role-assessment";
import { updateRoleAssessmentContent } from "@/server/services/roles/update-role-assessment-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveRoleAssessmentServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleAssessmentId: string;
  title: string;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  /** A simulation's scenario; undefined keeps the saved one. */
  exercises?: SimulationExercise[];
  /** A code assessment's success criteria; undefined keeps the saved ones. */
  successCriteria?: RoleAssessmentSuccessCriterion[];
  /** A code assessment's grader reference; undefined keeps the saved one. */
  codeTaskReference?: CodeTaskReference | null;
  settings: RoleAssessmentSettings;
  /** Makes a draft active once saved. */
  publish: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The content goes first carrying the follow-up questions, so the settings
// write finds them unchanged and an issued assessment gains one version, not
// two. An active one passes the publish gate again, so a save can't empty it.
/** Save a role assessment's content and settings in one step, making it active when asked. */
export async function saveRoleAssessment({
  database = db,
  settings,
  publish,
  ...content
}: SaveRoleAssessmentServiceInput): Promise<SavedRoleAssessmentContent> {
  const scope = {
    organizationId: content.organizationId,
    actorUserId: content.actorUserId,
    roleAssessmentId: content.roleAssessmentId,
  };

  return database.transaction(async (transaction) => {
    const saved = await updateRoleAssessmentContent({
      ...content,
      followUpQuestions: toRoleAssessmentColumns(settings).followUpQuestions,
      database: transaction,
    });
    const roleAssessment = await updateRoleAssessment({
      ...scope,
      settings,
      database: transaction,
    });
    if (!publish && roleAssessment.status !== RoleAssessmentStatus.Active) {
      return { roleAssessment, body: saved.body };
    }
    return {
      roleAssessment: await setRoleAssessmentStatus({
        ...scope,
        status: RoleAssessmentStatus.Active,
        database: transaction,
      }),
      body: saved.body,
    };
  });
}
