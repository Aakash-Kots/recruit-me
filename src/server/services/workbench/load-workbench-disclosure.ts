import { eq } from "drizzle-orm";
import type {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { resolveWorkbenchDisclosure } from "@/lib/helpers/workbench/resolve-workbench-disclosure";
import type { WorkbenchDisclosure } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentSandbox,
  assessmentWorkbenchMetrics,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadWorkbenchDisclosureInput = {
  assessmentId: string;
  audience: DashboardAudience;
  status: AssessmentStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The stored rollup already holds every number the panel renders, so this reads
// one row and one existence check; the audience break lives in the pure resolver.
/** Read an assessment's stored rollup and resolve its disclosure for one audience. */
export async function loadWorkbenchDisclosure({
  assessmentId,
  audience,
  status,
  database = dbRead,
}: LoadWorkbenchDisclosureInput): Promise<WorkbenchDisclosure> {
  const [metricsRow, sandboxRow] = await Promise.all([
    database
      .select()
      .from(assessmentWorkbenchMetrics)
      .where(eq(assessmentWorkbenchMetrics.assessmentId, assessmentId))
      .limit(1),
    database
      .select({ id: assessmentSandbox.id })
      .from(assessmentSandbox)
      .where(eq(assessmentSandbox.assessmentId, assessmentId))
      .limit(1),
  ]);

  return resolveWorkbenchDisclosure({
    audience,
    status,
    metrics: metricsRow[0] ?? null,
    hasSandbox: sandboxRow.length > 0,
  });
}
