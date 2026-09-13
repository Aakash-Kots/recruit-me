import type { WorkbenchTerminalCommandPage } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  findWorkbenchAssessmentForOrganization,
  listWorkbenchTerminalCommandPage,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBusinessWorkbenchTerminalCommandsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  /** One-based; clamped into range rather than rejected. */
  page: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One page of an assessment's terminal commands for its workspace, newest first. */
export async function listBusinessWorkbenchTerminalCommands({
  organizationId,
  actorUserId,
  assessmentId,
  page,
  database = dbRead,
}: ListBusinessWorkbenchTerminalCommandsInput): Promise<WorkbenchTerminalCommandPage> {
  await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId,
    assessmentId,
    database,
  });

  return listWorkbenchTerminalCommandPage({ assessmentId, page, database });
}
