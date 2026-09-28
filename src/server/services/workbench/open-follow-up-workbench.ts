import { SandboxPurpose } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { WorkbenchNotOpenableError } from "@/lib/errors/workbench";
import { isFollowUpEnterable } from "@/lib/helpers/assessment-follow-ups/is-follow-up-enterable";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { OpenWorkbenchResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lockFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { launchSandbox } from "@/server/services/workbench/launch-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenFollowUpWorkbenchServiceInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Any environment: the follow-up box is cloned from the submitted commit, so an
// own-harness candidate answers in the same workbench as everyone else.
/** Bring a candidate's follow-up sandbox up at their submitted commit. */
export async function openFollowUpWorkbench({
  userId,
  assessmentId,
  database = db,
}: OpenFollowUpWorkbenchServiceInput): Promise<OpenWorkbenchResult> {
  return launchSandbox({
    userId,
    assessmentId,
    purpose: SandboxPurpose.FollowUp,
    database,
    authorize: async (transaction) => {
      const locked = await lockAssessmentForCandidate({
        userId,
        assessmentId,
        database: transaction,
      });
      if (!locked) throw new AssessmentNotFoundError();

      const followUp = await lockFollowUpByAssessmentId({
        assessmentId,
        database: transaction,
      });
      if (
        !isFollowUpEnterable({
          assessmentStatus: toAssessmentStatus(locked.status),
          followUp: followUp && {
            status: toAssessmentFollowUpStatus(followUp.status),
            consentedAt: followUp.consentedAt,
          },
        })
      ) {
        throw new WorkbenchNotOpenableError(
          "The follow-up workbench opens only after consent and before the follow-up closes",
        );
      }
      if (locked.submissionHeadSha === null) {
        throw new WorkbenchNotOpenableError(
          "The follow-up has no submitted commit to open",
        );
      }
    },
  });
}
