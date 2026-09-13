import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { isReleasedToCandidate } from "@/lib/helpers/workbench/is-released-to-candidate";
import type { WorkbenchTerminalCommandPage } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { listWorkbenchTerminalCommandPage } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCandidateWorkbenchTerminalCommandsInput = {
  userId: string;
  assessmentId: string;
  /** One-based; clamped into range rather than rejected. */
  page: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Gated on release like the rest of the mirror: before submission the log reads
// as missing, so nothing a candidate can watch is a target they can play to.
/** One page of a candidate's own terminal commands, once the work is out of their hands. */
export async function listCandidateWorkbenchTerminalCommands({
  userId,
  assessmentId,
  page,
  database = dbRead,
}: ListCandidateWorkbenchTerminalCommandsInput): Promise<WorkbenchTerminalCommandPage> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row || !isReleasedToCandidate(toAssessmentStatus(row.status))) {
    throw new AssessmentNotFoundError();
  }

  return listWorkbenchTerminalCommandPage({ assessmentId, page, database });
}
