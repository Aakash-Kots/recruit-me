import {
  STEERING_NARRATIVE_PROMPT_VERSION,
  STEERING_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { CaptureMetricName } from "@/lib/enums/capture";
import { IncidentRecordingStatus } from "@/lib/enums/eval-incidents";
import { toSteeringCoverage } from "@/lib/helpers/eval-incidents/steering-scoring";
import type {
  StoredEvalIncident,
  StoreSteeringResultInput,
} from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadRecordMetrics } from "@/server/services/capture-query/load-record-metrics";
import { announceEvalRunFinished } from "@/server/services/assessment-evals/helpers";
import { storeEvalRunResult } from "@/server/services/assessment-evals/store-eval-run-result";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreSteeringResultServiceInput = StoreSteeringResultInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The recording check version the run's observed incidents carry, or null when none was observed. */
function toRecordingPromptVersion(
  incidents: readonly StoredEvalIncident[],
): number | null {
  const versions = incidents.flatMap(({ recording }) =>
    recording?.status === IncidentRecordingStatus.Observed
      ? [recording.promptVersion]
      : [],
  );
  return versions.length === 0 ? null : Math.max(...versions);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A run the cap kept from every text call is stamped with the model it would
// have asked. Announced only once the write commits.
/** Write a levelled Steering run's result, coverage and versions, then announce it. */
export async function storeSteeringResult({
  runId,
  attempt,
  sessionRecordId,
  built,
  answered,
  levels,
  narrative,
  database = db,
}: StoreSteeringResultServiceInput): Promise<void> {
  const [incidents, metrics] = await Promise.all([
    listEvalIncidents({ runId, attempt, database }),
    loadRecordMetrics({ sessionRecordId, database }),
  ]);
  const coverage = toSteeringCoverage({
    built,
    incidents,
    unrecorded: {
      unrecordedPromptCount:
        metrics[CaptureMetricName.UnrecordedPromptCount] ?? 0,
      unrecordedEditCount: metrics[CaptureMetricName.UnrecordedEditCount] ?? 0,
    },
    failedQuoteCount: answered.failedQuoteCount,
    isCostCapReached: answered.isCostCapReached || narrative.isCostCapReached,
    isPartialEvidence: levels.isPartialEvidence,
  });

  await storeEvalRunResult({
    runId,
    attempt,
    judgement: {
      status: AssessmentEvalRunStatus.Completed,
      level: levels.level,
      summary: narrative.summary,
      dimensions: narrative.dimensions,
      strengths: narrative.strengths,
      concerns: narrative.concerns,
      issues: null,
      criteria: null,
      coverage,
      narrativePromptVersion: STEERING_NARRATIVE_PROMPT_VERSION,
      recordingPromptVersion: toRecordingPromptVersion(incidents),
      promptVersion: STEERING_PROMPT_VERSION,
      modelId: narrative.modelId ?? answered.modelId ?? MODEL_ASSESSMENT_EVAL,
      providerSlug: narrative.providerSlug ?? answered.providerSlug,
    },
    database,
  });
  await announceEvalRunFinished({ runId, attempt, database });
}
