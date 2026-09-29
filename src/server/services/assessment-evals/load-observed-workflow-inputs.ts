import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { summarizeObservedWorkflow } from "@/lib/helpers/recording-observations/summarize-observed-workflow";
import type { ObservedWorkflowInputs } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";
import {
  loadRecordingObservationBrief,
  loadStoredRecordingObservations,
} from "@/server/services/recording-observations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadObservedWorkflowInputsInput = {
  runId: string;
  assessmentId: string;
  /** Windows the run listed, after the cap. */
  listedWindowCount: number;
  omittedWindowCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Loaded inside the judge step so observations never cross a step boundary.
/** Load the brief, the run's readable window observations, its timeline, gaps and metrics. */
export async function loadObservedWorkflowInputs({
  runId,
  assessmentId,
  listedWindowCount,
  omittedWindowCount,
  database = db,
}: LoadObservedWorkflowInputsInput): Promise<ObservedWorkflowInputs> {
  const [brief, stored, coverage] = await Promise.all([
    loadRecordingObservationBrief({ assessmentId, database }),
    loadStoredRecordingObservations({ assessmentId, runId, database }),
    findRecordingCoverageStamp({
      assessmentId,
      kind: AssessmentRecordingKind.WorkSession,
      database,
    }),
  ]);
  return {
    briefTitle: brief.title,
    briefBody: brief.body,
    observations: stored.windows,
    timeline: stored.timeline,
    metrics: summarizeObservedWorkflow({
      observations: stored.windows,
      listedWindowCount,
      omittedWindowCount,
      coverageRatio: coverage?.coverageRatio ?? 0,
    }),
    gaps: coverage?.gaps ?? [],
  };
}
