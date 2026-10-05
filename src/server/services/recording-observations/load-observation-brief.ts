import { eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { RecordingObservationBrief } from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, roleAssessment } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadObservationBriefInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The brief an assessment was issued with, as every observation window's context shows it. */
export async function loadObservationBrief({
  assessmentId,
  database = db,
}: LoadObservationBriefInput): Promise<RecordingObservationBrief> {
  const [brief] = await database
    .select({ title: roleAssessment.title, body: roleAssessment.body })
    .from(assessment)
    .innerJoin(
      roleAssessment,
      eq(roleAssessment.id, assessment.roleAssessmentId),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (brief === undefined) throw new AssessmentNotFoundError();
  return brief;
}
