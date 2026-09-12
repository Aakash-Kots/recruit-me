import { eq } from "drizzle-orm";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentEnvironmentInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The freeze path reads this alone to decide whether to wait for late telemetry
// and roll up; a local assessment has neither a sandbox nor a workbench row.
/** Read which environment an assessment runs in, pinned at issue. */
export async function loadAssessmentEnvironment({
  assessmentId,
  database = db,
}: LoadAssessmentEnvironmentInput): Promise<AssessmentEnvironment> {
  const [row] = await database
    .select({ environment: assessment.environment })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (!row) throw new AssessmentNotFoundError();

  return toAssessmentEnvironment(row.environment);
}
