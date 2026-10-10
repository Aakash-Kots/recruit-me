import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { computeSteeringLevels } from "@/lib/helpers/eval-incidents/steering-scoring";
import type {
  ScoredSteeringRun,
  ScoreSteeringRunInput,
} from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadSteeringAttemptTiming } from "@/server/services/eval-incidents/helpers";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreSteeringRunServiceInput = ScoreSteeringRunInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A record with no start time has no attempt to place incidents in, so it reads
// as too little agent work rather than failing the run.
/** Level a run's incidents by the fixed outcome table, or say why none could be levelled. */
export async function scoreSteeringRun({
  runId,
  attempt,
  sessionRecordId,
  codeIssuesStatus,
  isCostCapReached,
  database = db,
}: ScoreSteeringRunServiceInput): Promise<ScoredSteeringRun> {
  const [incidents, timing] = await Promise.all([
    listEvalIncidents({ runId, attempt, database }),
    loadSteeringAttemptTiming({ sessionRecordId, database }),
  ]);
  if (timing === null) {
    return {
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.TooLittleAgentWork,
    };
  }
  return computeSteeringLevels({
    incidents,
    timing,
    codeIssuesStatus,
    isCostCapReached,
  });
}
