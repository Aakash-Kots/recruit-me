import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { SandboxPurpose } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { WorkbenchNotOpenableError } from "@/lib/errors/workbench";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { OpenWorkbenchResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { launchSandbox } from "@/server/services/workbench/launch-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenWorkbenchServiceInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Bring a candidate's workbench up, creating, resuming, or reporting the sandbox. */
export async function openWorkbench({
  userId,
  assessmentId,
  database = db,
}: OpenWorkbenchServiceInput): Promise<OpenWorkbenchResult> {
  return launchSandbox({
    userId,
    assessmentId,
    purpose: SandboxPurpose.Work,
    database,
    authorize: async (transaction) => {
      const locked = await lockAssessmentForCandidate({
        userId,
        assessmentId,
        database: transaction,
      });
      if (!locked) throw new AssessmentNotFoundError();

      if (toAssessmentEnvironment(locked.environment) !== AssessmentEnvironment.Workbench) {
        throw new WorkbenchNotOpenableError(
          "This assessment is worked on locally, not in a workbench",
        );
      }
      if (toAssessmentStatus(locked.status) !== AssessmentStatus.InProgress) {
        throw new WorkbenchNotOpenableError(
          "The workbench is only open while the assessment is in progress",
        );
      }
    },
  });
}
