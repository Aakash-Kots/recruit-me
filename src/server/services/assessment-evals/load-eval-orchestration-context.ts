import { eq } from "drizzle-orm";
import { requireCodeAssessment } from "@/lib/helpers/assessments/require-code-assessment";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { EvalHeadShaMismatchError } from "@/lib/errors/assessment-evals";
import type { EvalOrchestrationContext } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadEvalOrchestrationContextInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read what the orchestrator needs to create one submission's eval runs. */
export async function loadEvalOrchestrationContext({
  assessmentId,
  headSha,
  database = db,
}: LoadEvalOrchestrationContextInput): Promise<EvalOrchestrationContext> {
  const [row] = await database
    .select({
      organizationId: assessment.organizationId,
      kind: assessment.kind,
      environment: assessment.environment,
      evals: assessment.evals,
      submissionHeadSha: assessment.submissionHeadSha,
      baselineSha: assessmentRepository.baselineSha,
      screenRecordingRequired: assessment.screenRecordingRequired,
      recordingConsentVersion: assessment.recordingConsentVersion,
    })
    .from(assessment)
    .leftJoin(
      assessmentRepository,
      eq(assessmentRepository.assessmentId, assessment.id),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (row === undefined) throw new AssessmentNotFoundError();
  if (row.submissionHeadSha !== headSha) throw new EvalHeadShaMismatchError();

  return {
    assessmentId,
    organizationId: row.organizationId,
    environment: requireCodeAssessment(row).environment,
    evals: toAssessmentEvals(row.evals),
    headSha,
    baselineSha: row.baselineSha ?? null,
    screenRecordingRequired: row.screenRecordingRequired,
    recordingConsentVersion: row.recordingConsentVersion,
  };
}
